import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, isNull, lte, ne } from 'drizzle-orm';
import { formatarLogEstruturado } from '../../common/logging/sanitizador-log';
import { empresas, sessoes, tentativasLogin, usuarios } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { UsuarioAutenticado } from './auth.types';
import {
  gerarCodigosRecuperacao,
  gerarOtpAuthUri,
  gerarSegredoTotp,
  hashCodigoRecuperacao,
  JANELA_REAUTENTICACAO_MS,
  MFA_BLOQUEIO_MS,
  MFA_MAX_FALHAS,
  verificarCodigoTotp,
} from './mfa-totp';
import {
  compararEmTempoConstante,
  confereSenha,
  erroDeSenhaNova,
  hashFalso,
  hashSenha,
  validarSenhaContraVazamentos,
} from './senha';
import { gerarTokenSessao, hashTokenSessao, LimitadorFalhasSessaoIp, parseTokenSessao } from './sessao-token';

export const MSG_LOGIN_INVALIDO = 'Credenciais inválidas';
export const MSG_SESSAO_INVALIDA = 'Sessão inválida ou expirada. Faça login novamente';
const MSG_CONTA_BLOQUEADA = 'Muitas tentativas para esta conta. Aguarde antes de tentar novamente.';
const MSG_SESSAO_IP_BLOQUEADO = 'Muitas tentativas inválidas de sessão. Aguarde antes de tentar novamente.';
const MSG_MFA_INVALIDO = 'Código de verificação inválido.';
const MSG_MFA_BLOQUEADO = 'Muitas tentativas inválidas de MFA. Aguarde antes de tentar novamente.';

export const EXPIRACAO_ABSOLUTA_SESSAO_MS = 12 * 60 * 60 * 1000;
export const EXPIRACAO_INATIVIDADE_SESSAO_MS = 2 * 60 * 60 * 1000;
export const INTERVALO_ATUALIZACAO_ULTIMO_ACESSO_MS = 60_000;

const FALHAS_PARA_BLOQUEIO = 5;
const BLOQUEIO_BASE_MS = 60_000;
const BLOQUEIO_MAX_MS = 15 * 60_000;

export function exigirReautenticacaoRecente(usuario: UsuarioAutenticado, agoraMs = Date.now()) {
  if (!usuario.reautenticadoEm || agoraMs - usuario.reautenticadoEm.getTime() > JANELA_REAUTENTICACAO_MS) {
    throw new ForbiddenException({
      message: 'Confirme sua senha novamente para realizar esta ação sensível.',
      codigo: 'REAUTENTICACAO_OBRIGATORIA',
    });
  }
}

export function sanitizarLogTexto(valor: string): string {
  let limpo = '';
  for (const ch of valor) {
    const code = ch.charCodeAt(0);
    limpo += code < 32 || code === 127 ? ' ' : ch;
    if (limpo.length >= 64) break;
  }
  return limpo;
}

export function resumoLogEmail(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12);
}

/** Chave determinística por (empresa, email) sem expor dados em claro na tabela tentativas_login. */
export function chaveTentativaLogin(codigoEmpresa: string, email: string): string {
  const emp = codigoEmpresa.trim().toLowerCase();
  const em = email.trim().toLowerCase();
  return createHash('sha256').update(`${emp}:${em}`).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly hashParaEmailInexistente = hashFalso();
  private readonly limitadorSessaoIp: LimitadorFalhasSessaoIp;

  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
    @Optional() limitadorSessaoIp?: LimitadorFalhasSessaoIp,
  ) {
    this.limitadorSessaoIp = limitadorSessaoIp ?? new LimitadorFalhasSessaoIp();
  }

  async login(codigoEmpresa: string, email: string, senha: string, ip: string) {
    const codigoNorm = codigoEmpresa.trim().toLowerCase();
    const emailNorm = email.trim().toLowerCase();
    const chaveConta = chaveTentativaLogin(codigoNorm, emailNorm);
    const contaResumo = chaveConta.slice(0, 12);
    const ipLimpo = sanitizarLogTexto(ip);

    await this.verificarBloqueioConta(chaveConta, contaResumo, ipLimpo);

    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ id: empresas.id, estado: empresas.estado })
        .from(empresas)
        .where(eq(empresas.codigo, codigoNorm))
        .limit(1),
    );

    if (!empresa || empresa.estado !== 'ATIVA') {
      // Executa bcrypt falso para igualar o tempo de resposta e evitar oráculo de empresas.
      await confereSenha(senha, this.hashParaEmailInexistente);
      await this.registrarFalhaConta(chaveConta);
      this.logger.warn(formatarLogEstruturado('warn', 'auth.login_recusado', { conta: contaResumo, ip: ipLimpo }));
      throw new UnauthorizedException(MSG_LOGIN_INVALIDO);
    }

    // Abre transação com o contexto da empresa antes de ler `usuarios` (compatível com FORCE RLS).
    const usuario = await this.tenantDb.emTransacao(async (tx) => {
      const [encontrado] = await tx
        .select()
        .from(usuarios)
        .where(and(eq(usuarios.tenantId, empresa.id), eq(usuarios.email, emailNorm)))
        .limit(1);
      return encontrado ?? null;
    }, empresa.id);

    const senhaConfere = await confereSenha(senha, usuario?.senhaHash ?? this.hashParaEmailInexistente);
    const senhaTemporariaExpirada = Boolean(
      usuario?.trocaSenhaObrigatoria &&
      usuario.senhaTemporariaExpiraEm &&
      usuario.senhaTemporariaExpiraEm.getTime() <= Date.now(),
    );

    // Erro genérico igual para empresa/usuário inexistente, senha temporária expirada (>72h) ou senha errada
    if (!usuario || !senhaConfere || !usuario.ativo || senhaTemporariaExpirada) {
      await this.registrarFalhaConta(chaveConta);
      this.logger.warn(formatarLogEstruturado('warn', 'auth.login_recusado', { conta: contaResumo, ip: ipLimpo }));
      throw new UnauthorizedException(MSG_LOGIN_INVALIDO);
    }

    await this.limparFalhasConta(chaveConta);

    const resposta = await this.tenantDb.emTransacao(async (tx) => {
      return this.criarSessao(tx, usuario, ipLimpo);
    }, empresa.id);

    this.logger.log(formatarLogEstruturado('info', 'auth.login_ok', { usuarioId: usuario.id, ip: ipLimpo }));
    return resposta;
  }

  async validarToken(token: string, ip = 'desconhecido'): Promise<UsuarioAutenticado> {
    const ipLimpo = sanitizarLogTexto(ip);
    if (this.limitadorSessaoIp.estaBloqueado(ipLimpo)) {
      throw new HttpException(MSG_SESSAO_IP_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
    }

    const analisado = parseTokenSessao(token);
    if (!analisado) {
      this.limitadorSessaoIp.registrarFalha(ipLimpo);
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ id: empresas.id, estado: empresas.estado })
        .from(empresas)
        .where(eq(empresas.id, analisado.tenantId))
        .limit(1),
    );

    if (!empresa || empresa.estado !== 'ATIVA') {
      this.limitadorSessaoIp.registrarFalha(ipLimpo);
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    const tokenHash = hashTokenSessao(token);
    const agoraMs = Date.now();

    const autenticado = await this.tenantDb.emTransacao(async (tx) => {
      const [linha] = await tx
        .select({
          sessaoId: sessoes.id,
          expiraEm: sessoes.expiraEm,
          ultimoAcessoEm: sessoes.ultimoAcessoEm,
          revogadaEm: sessoes.revogadaEm,
          mfaVerificadoEm: sessoes.mfaVerificadoEm,
          reautenticadoEm: sessoes.reautenticadoEm,
          usuarioId: usuarios.id,
          tenantId: usuarios.tenantId,
          nome: usuarios.nome,
          email: usuarios.email,
          perfil: usuarios.perfil,
          ativo: usuarios.ativo,
          trocaSenhaObrigatoria: usuarios.trocaSenhaObrigatoria,
          mfaObrigatorio: usuarios.mfaObrigatorio,
          mfaAtivo: usuarios.mfaAtivo,
        })
        .from(sessoes)
        .innerJoin(usuarios, and(eq(usuarios.tenantId, sessoes.tenantId), eq(usuarios.id, sessoes.usuarioId)))
        .where(and(eq(sessoes.tenantId, empresa.id), eq(sessoes.tokenHash, tokenHash)))
        .limit(1);

      if (!linha || !linha.ativo || linha.revogadaEm !== null) {
        return null;
      }

      if (linha.expiraEm.getTime() <= agoraMs) {
        return null;
      }

      if (agoraMs - linha.ultimoAcessoEm.getTime() > EXPIRACAO_INATIVIDADE_SESSAO_MS) {
        return null;
      }

      // Atualiza ultimo_acesso_em no máximo 1 vez por minuto para evitar escrita a cada requisição
      if (agoraMs - linha.ultimoAcessoEm.getTime() >= INTERVALO_ATUALIZACAO_ULTIMO_ACESSO_MS) {
        await tx
          .update(sessoes)
          .set({ ultimoAcessoEm: new Date(agoraMs) })
          .where(
            and(
              eq(sessoes.id, linha.sessaoId),
              lte(sessoes.ultimoAcessoEm, new Date(agoraMs - INTERVALO_ATUALIZACAO_ULTIMO_ACESSO_MS)),
            ),
          );
      }

      const exigeMfa = linha.mfaAtivo || (linha.perfil === 'ADMIN' && linha.mfaObrigatorio);
      const mfaPendente = exigeMfa && linha.mfaVerificadoEm === null;

      return {
        id: linha.usuarioId,
        tenantId: linha.tenantId,
        sessaoId: linha.sessaoId,
        nome: linha.nome,
        email: linha.email,
        perfil: linha.perfil,
        trocaSenhaObrigatoria: linha.trocaSenhaObrigatoria,
        mfaAtivo: linha.mfaAtivo,
        mfaPendente,
        reautenticadoEm: linha.reautenticadoEm,
      };
    }, empresa.id);

    if (!autenticado) {
      this.limitadorSessaoIp.registrarFalha(ipLimpo);
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    return autenticado;
  }

  async logout(usuario: UsuarioAutenticado) {
    await this.tenantDb.emTransacao(async (tx) => {
      await tx
        .update(sessoes)
        .set({ revogadaEm: new Date() })
        .where(and(eq(sessoes.id, usuario.sessaoId), isNull(sessoes.revogadaEm)));

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'SESSAO_REVOGADA',
          alvoTipo: 'sessao',
          alvoId: usuario.sessaoId,
        },
        tx,
      );
    }, usuario.tenantId);

    return { ok: true };
  }

  async trocarSenha(usuarioId: number, senhaAtual: string, novaSenha: string, ip = '') {
    const ipLimpo = sanitizarLogTexto(ip);

    const resposta = await this.tenantDb.emTransacao(async (tx) => {
      const [usuario] = await tx.select().from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1);
      if (!usuario) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);

      if (!(await confereSenha(senhaAtual, usuario.senhaHash))) {
        throw new BadRequestException('Senha atual incorreta');
      }
      const erro = erroDeSenhaNova(novaSenha);
      if (erro) throw new BadRequestException(erro);
      if (novaSenha === senhaAtual) {
        throw new BadRequestException('A nova senha deve ser diferente da atual');
      }

      if (process.env.VERIFICAR_SENHA_VAZADA !== 'false' && process.env.NODE_ENV !== 'test') {
        const erroVazamento = await validarSenhaContraVazamentos(novaSenha, {
          aoIndisponivel: async () => {
            this.logger.warn(formatarLogEstruturado('warn', 'auth.senha_vazada_servico_indisponivel', { usuarioId }));
            await this.auditoria.registrar(
              {
                tenantId: usuario.tenantId,
                autorUsuarioId: usuario.id,
                autorTipo: 'SISTEMA',
                acao: 'SENHA_VAZADA_VERIFICACAO_INDISPONIVEL',
                alvoTipo: 'usuario',
                alvoId: String(usuario.id),
              },
              tx,
            );
          },
        });
        if (erroVazamento) throw new BadRequestException(erroVazamento);
      }

      const novoHash = await hashSenha(novaSenha);
      await tx
        .update(usuarios)
        .set({
          senhaHash: novoHash,
          trocaSenhaObrigatoria: false,
          senhaTemporariaExpiraEm: null,
        })
        .where(eq(usuarios.id, usuario.id));

      // Derruba todas as sessões abertas do usuário ao trocar a senha
      await tx
        .update(sessoes)
        .set({ revogadaEm: new Date() })
        .where(and(eq(sessoes.usuarioId, usuario.id), isNull(sessoes.revogadaEm)));

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'SENHA_ALTERADA',
          alvoTipo: 'usuario',
          alvoId: String(usuario.id),
        },
        tx,
      );

      return this.criarSessao(
        tx,
        { ...usuario, senhaHash: novoHash, trocaSenhaObrigatoria: false, senhaTemporariaExpiraEm: null },
        ipLimpo,
      );
    });

    this.logger.log(formatarLogEstruturado('info', 'auth.senha_alterada', { usuarioId }));
    return resposta;
  }

  async iniciarMfa(usuario: UsuarioAutenticado) {
    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db.select({ codigo: empresas.codigo }).from(empresas).where(eq(empresas.id, usuario.tenantId)).limit(1),
    );
    const segredo = gerarSegredoTotp();

    await this.tenantDb.emTransacao(async (tx) => {
      const [atual] = await tx.select().from(usuarios).where(eq(usuarios.id, usuario.id)).limit(1);
      if (!atual) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
      if (atual.mfaAtivo) {
        throw new BadRequestException('MFA já está ativo. Use a reconfiguração com reautenticação.');
      }
      await tx.update(usuarios).set({ mfaSegredo: segredo }).where(eq(usuarios.id, usuario.id));
    });

    return {
      segredo,
      otpauthUri: gerarOtpAuthUri(segredo, usuario.email, empresa?.codigo ?? 'empresa'),
    };
  }

  async confirmarMfa(usuario: UsuarioAutenticado, codigo: string) {
    return this.tenantDb.emTransacao(async (tx) => {
      const [atual] = await tx.select().from(usuarios).where(eq(usuarios.id, usuario.id)).limit(1);
      if (!atual || !atual.mfaSegredo) {
        throw new BadRequestException('Inicie o cadastro de MFA antes de confirmar.');
      }

      const resultado = verificarCodigoTotp(atual.mfaSegredo, codigo, atual.mfaUltimoPassoUsado);
      if (!resultado.valido) {
        throw new UnauthorizedException(MSG_MFA_INVALIDO);
      }

      const { emClaro, hashes } = gerarCodigosRecuperacao(8);
      const agora = new Date();

      await tx
        .update(usuarios)
        .set({
          mfaAtivo: true,
          mfaUltimoPassoUsado: resultado.passo,
          mfaFalhas: 0,
          mfaBloqueadoAte: null,
          mfaCodigosRecuperacao: hashes,
        })
        .where(eq(usuarios.id, usuario.id));

      await tx
        .update(sessoes)
        .set({ mfaVerificadoEm: agora, reautenticadoEm: agora })
        .where(eq(sessoes.id, usuario.sessaoId));

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'MFA_ATIVADO',
          alvoTipo: 'usuario',
          alvoId: String(usuario.id),
        },
        tx,
      );

      return { mfaAtivo: true, codigosRecuperacao: emClaro };
    });
  }

  async verificarMfa(usuario: UsuarioAutenticado, codigo: string) {
    const desfecho = await this.tenantDb.emTransacao(async (tx) => {
      const [atual] = await tx.select().from(usuarios).where(eq(usuarios.id, usuario.id)).limit(1);
      if (!atual || !atual.mfaAtivo || !atual.mfaSegredo) {
        throw new BadRequestException('MFA não está configurado para este usuário.');
      }

      if (atual.mfaBloqueadoAte && atual.mfaBloqueadoAte.getTime() > Date.now()) {
        return { ok: false as const, bloqueado: true };
      }

      const resultado = verificarCodigoTotp(atual.mfaSegredo, codigo, atual.mfaUltimoPassoUsado);
      if (!resultado.valido) {
        const falhas = atual.mfaFalhas + 1;
        const bloqueadoAte = falhas >= MFA_MAX_FALHAS ? new Date(Date.now() + MFA_BLOQUEIO_MS) : null;
        await tx
          .update(usuarios)
          .set({ mfaFalhas: falhas, mfaBloqueadoAte: bloqueadoAte })
          .where(eq(usuarios.id, usuario.id));
        // Retorna em vez de lançar para a transação commitar o contador de falhas/bloqueio
        return { ok: false as const, bloqueado: Boolean(bloqueadoAte) };
      }

      const agora = new Date();
      await tx
        .update(usuarios)
        .set({ mfaUltimoPassoUsado: resultado.passo, mfaFalhas: 0, mfaBloqueadoAte: null })
        .where(eq(usuarios.id, usuario.id));

      await tx.update(sessoes).set({ mfaVerificadoEm: agora }).where(eq(sessoes.id, usuario.sessaoId));

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'MFA_VERIFICADO',
          alvoTipo: 'sessao',
          alvoId: usuario.sessaoId,
        },
        tx,
      );

      return { ok: true as const };
    });

    if (!desfecho.ok) {
      if (desfecho.bloqueado) {
        throw new HttpException(MSG_MFA_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new UnauthorizedException(MSG_MFA_INVALIDO);
    }

    return { ok: true };
  }

  async recuperarMfa(usuario: UsuarioAutenticado, codigoRecuperacao: string) {
    const desfecho = await this.tenantDb.emTransacao(async (tx) => {
      const [atual] = await tx.select().from(usuarios).where(eq(usuarios.id, usuario.id)).limit(1);
      if (!atual || !atual.mfaAtivo) {
        throw new BadRequestException('MFA não está configurado para este usuário.');
      }

      if (atual.mfaBloqueadoAte && atual.mfaBloqueadoAte.getTime() > Date.now()) {
        return { ok: false as const, bloqueado: true };
      }

      const hashInformado = hashCodigoRecuperacao(codigoRecuperacao);
      const indice = atual.mfaCodigosRecuperacao.findIndex((h) => compararEmTempoConstante(h, hashInformado));
      if (indice === -1) {
        const falhas = atual.mfaFalhas + 1;
        const bloqueadoAte = falhas >= MFA_MAX_FALHAS ? new Date(Date.now() + MFA_BLOQUEIO_MS) : null;
        await tx
          .update(usuarios)
          .set({ mfaFalhas: falhas, mfaBloqueadoAte: bloqueadoAte })
          .where(eq(usuarios.id, usuario.id));
        return { ok: false as const, bloqueado: Boolean(bloqueadoAte) };
      }

      const restantes = atual.mfaCodigosRecuperacao.filter((_, i) => i !== indice);
      const agora = new Date();

      await tx
        .update(usuarios)
        .set({ mfaCodigosRecuperacao: restantes, mfaFalhas: 0, mfaBloqueadoAte: null })
        .where(eq(usuarios.id, usuario.id));

      await tx.update(sessoes).set({ mfaVerificadoEm: agora }).where(eq(sessoes.id, usuario.sessaoId));

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'MFA_RECUPERACAO_USADA',
          alvoTipo: 'usuario',
          alvoId: String(usuario.id),
          estadoNovo: { codigosRestantes: restantes.length },
        },
        tx,
      );

      return { ok: true as const, codigosRestantes: restantes.length };
    });

    if (!desfecho.ok) {
      if (desfecho.bloqueado) {
        throw new HttpException(MSG_MFA_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new UnauthorizedException(MSG_MFA_INVALIDO);
    }

    return { ok: true, codigosRestantes: desfecho.codigosRestantes };
  }

  async reautenticar(usuario: UsuarioAutenticado, senha: string, codigoTotp?: string) {
    return this.tenantDb.emTransacao(async (tx) => {
      const [atual] = await tx.select().from(usuarios).where(eq(usuarios.id, usuario.id)).limit(1);
      if (!atual) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);

      if (!(await confereSenha(senha, atual.senhaHash))) {
        throw new UnauthorizedException('Senha incorreta.');
      }

      if (atual.mfaAtivo && atual.mfaSegredo) {
        if (!codigoTotp) {
          throw new BadRequestException('Informe o código TOTP para concluir a reautenticação.');
        }
        const resultado = verificarCodigoTotp(atual.mfaSegredo, codigoTotp, atual.mfaUltimoPassoUsado);
        if (!resultado.valido) {
          throw new UnauthorizedException(MSG_MFA_INVALIDO);
        }
        await tx.update(usuarios).set({ mfaUltimoPassoUsado: resultado.passo }).where(eq(usuarios.id, usuario.id));
      }

      const agora = new Date();
      await tx.update(sessoes).set({ reautenticadoEm: agora }).where(eq(sessoes.id, usuario.sessaoId));

      return { ok: true, reautenticadoEm: agora.toISOString() };
    });
  }

  async reconfigurarMfa(usuario: UsuarioAutenticado) {
    exigirReautenticacaoRecente(usuario);

    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db.select({ codigo: empresas.codigo }).from(empresas).where(eq(empresas.id, usuario.tenantId)).limit(1),
    );
    const novoSegredo = gerarSegredoTotp();

    await this.tenantDb.emTransacao(async (tx) => {
      await tx
        .update(usuarios)
        .set({
          mfaAtivo: false,
          mfaSegredo: novoSegredo,
          mfaUltimoPassoUsado: null,
          mfaCodigosRecuperacao: [],
        })
        .where(eq(usuarios.id, usuario.id));

      // Derruba outras sessões abertas ao trocar MFA (D5)
      await tx
        .update(sessoes)
        .set({ revogadaEm: new Date() })
        .where(and(eq(sessoes.usuarioId, usuario.id), ne(sessoes.id, usuario.sessaoId), isNull(sessoes.revogadaEm)));

      await tx.update(sessoes).set({ mfaVerificadoEm: null }).where(eq(sessoes.id, usuario.sessaoId));

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'MFA_RECONFIGURADO',
          alvoTipo: 'usuario',
          alvoId: String(usuario.id),
        },
        tx,
      );
    });

    return {
      segredo: novoSegredo,
      otpauthUri: gerarOtpAuthUri(novoSegredo, usuario.email, empresa?.codigo ?? 'empresa'),
    };
  }

  private async criarSessao(tx: Transacao, usuario: typeof usuarios.$inferSelect, ipLimpo: string) {
    const accessToken = gerarTokenSessao(usuario.tenantId);
    const tokenHash = hashTokenSessao(accessToken);
    // relógio da API, o mesmo da validação: com o do banco atrasado, a sessão já nasceria expirada
    const agora = new Date();
    const expiraEm = new Date(agora.getTime() + EXPIRACAO_ABSOLUTA_SESSAO_MS);

    const [sessao] = await tx
      .insert(sessoes)
      .values({
        tenantId: usuario.tenantId,
        usuarioId: usuario.id,
        tokenHash,
        criadaEm: agora,
        ultimoAcessoEm: agora,
        expiraEm,
        ipCriacao: ipLimpo || null,
      })
      .returning({ id: sessoes.id });

    await this.auditoria.registrar(
      {
        tenantId: usuario.tenantId,
        autorUsuarioId: usuario.id,
        autorTipo: 'USUARIO',
        acao: 'SESSAO_CRIADA',
        alvoTipo: 'sessao',
        alvoId: sessao.id,
      },
      tx,
    );

    const exigeMfa = usuario.mfaAtivo || (usuario.perfil === 'ADMIN' && usuario.mfaObrigatorio);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiraEm: expiraEm.toISOString(),
      trocaSenhaObrigatoria: usuario.trocaSenhaObrigatoria,
      mfaPendente: exigeMfa,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        perfil: usuario.perfil,
      },
    };
  }

  private async verificarBloqueioConta(chaveConta: string, contaResumo: string, ipLimpo: string) {
    const [estado] = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ bloqueadoAte: tentativasLogin.bloqueadoAte })
        .from(tentativasLogin)
        .where(eq(tentativasLogin.chaveConta, chaveConta))
        .limit(1),
    );

    if (estado?.bloqueadoAte && estado.bloqueadoAte.getTime() > Date.now()) {
      this.logger.warn(formatarLogEstruturado('warn', 'auth.conta_bloqueada', { conta: contaResumo, ip: ipLimpo }));
      throw new HttpException(MSG_CONTA_BLOQUEADA, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async registrarFalhaConta(chaveConta: string) {
    await this.tenantDb.semContextoGlobal(async (db) => {
      const [atual] = await db
        .select({ falhas: tentativasLogin.falhas })
        .from(tentativasLogin)
        .where(eq(tentativasLogin.chaveConta, chaveConta))
        .limit(1);

      const falhas = (atual?.falhas ?? 0) + 1;
      let bloqueadoAte: Date | null = null;
      if (falhas >= FALHAS_PARA_BLOQUEIO) {
        const expoente = falhas - FALHAS_PARA_BLOQUEIO;
        const duracao = Math.min(BLOQUEIO_BASE_MS * 2 ** expoente, BLOQUEIO_MAX_MS);
        bloqueadoAte = new Date(Date.now() + duracao);
      }

      await db
        .insert(tentativasLogin)
        .values({ chaveConta, falhas, bloqueadoAte, atualizadoEm: new Date() })
        .onConflictDoUpdate({
          target: tentativasLogin.chaveConta,
          set: { falhas, bloqueadoAte, atualizadoEm: new Date() },
        });
    });
  }

  private async limparFalhasConta(chaveConta: string) {
    await this.tenantDb.semContextoGlobal((db) =>
      db.delete(tentativasLogin).where(eq(tentativasLogin.chaveConta, chaveConta)),
    );
  }
}
