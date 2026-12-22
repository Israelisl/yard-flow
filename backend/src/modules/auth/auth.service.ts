import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { formatarLogEstruturado } from '../../common/logging/sanitizador-log';
import { ASSUNTO_ESQUECI_SENHA, empresas, sessoes, suporteRegistros, tentativasLogin, usuarios } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { UsuarioAutenticado } from './auth.types';
import { chaveTentativaLogin, dispositivoConhecido, renovarDispositivo } from './dispositivo-login';
import {
  ehFormatoSenhaTemporaria,
  gerarCodigosRecuperacao,
  gerarOtpAuthUri,
  gerarSegredoTotp,
  hashCodigoRecuperacao,
  JANELA_REAUTENTICACAO_MS,
  MFA_BLOQUEIO_MS,
  MFA_MAX_FALHAS,
  protegerSegredoMfa,
  revelarSegredoMfa,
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
export const MSG_PEDIDO_RESET = 'Se os dados estiverem corretos, o pedido foi enviado.';
export const MSG_SESSAO_INVALIDA = 'Sessão inválida ou expirada. Faça login novamente';
const MSG_CONTA_BLOQUEADA =
  'Muitas tentativas para esta conta. Aguarde até 15 minutos ou peça ao administrador para redefinir sua senha.';
const MSG_SESSAO_IP_BLOQUEADO = 'Muitas tentativas inválidas de sessão. Aguarde antes de tentar novamente.';
const MSG_MFA_INVALIDO = 'Código de verificação inválido.';
const MSG_MFA_BLOQUEADO = 'Muitas tentativas inválidas de verificação. Aguarde antes de tentar novamente.';

export const EXPIRACAO_ABSOLUTA_SESSAO_MS = 12 * 60 * 60 * 1000;
export const EXPIRACAO_INATIVIDADE_SESSAO_MS = 2 * 60 * 60 * 1000;
export const INTERVALO_ATUALIZACAO_ULTIMO_ACESSO_MS = 60_000;

const MSG_LOGIN_IP_BLOQUEADO = 'Muitas tentativas de login neste endereço. Aguarde 1 minuto e tente de novo.';

/** Falhas seguidas da mesma conta vindas do mesmo IP */
const FALHAS_ORIGEM_PARA_BLOQUEIO = 5;
/** Falhas somadas da conta, de qualquer IP: contém ataque distribuído sem que um único IP bloqueie outra pessoa */
const FALHAS_CONTA_PARA_BLOQUEIO = 20;
const FALHAS_LOGIN_POR_IP_MINUTO = 5;
const BLOQUEIO_BASE_MS = 60_000;
const BLOQUEIO_MAX_MS = 15 * 60_000;
const VALIDADE_FALHAS_MS = 24 * 60 * 60_000;

type LinhaUsuario = typeof usuarios.$inferSelect;

const estaBloqueadoPorFalhas = (usuario: LinhaUsuario) =>
  usuario.mfaBloqueadoAte !== null && usuario.mfaBloqueadoAte.getTime() > Date.now();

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

const chaveTentativaOrigem = (chaveConta: string, origem: string) =>
  createHash('sha256').update(`${chaveConta}:${origem}`).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly hashParaEmailInexistente = hashFalso();
  private readonly limitadorSessaoIp: LimitadorFalhasSessaoIp;
  private readonly limitadorLoginIp = new LimitadorFalhasSessaoIp(FALHAS_LOGIN_POR_IP_MINUTO);

  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
    @Optional() limitadorSessaoIp?: LimitadorFalhasSessaoIp,
  ) {
    this.limitadorSessaoIp = limitadorSessaoIp ?? new LimitadorFalhasSessaoIp();
  }

  async login(codigoEmpresa: string, email: string, senha: string, ip: string, dispositivos?: string) {
    const codigoNorm = codigoEmpresa.trim().toLowerCase();
    const emailNorm = email.trim().toLowerCase();
    const chaveConta = chaveTentativaLogin(codigoNorm, emailNorm);
    const contaResumo = chaveConta.slice(0, 12);
    const ipLimpo = sanitizarLogTexto(ip);
    // navegador em que a pessoa já entrou conta as próprias falhas, mesmo na rede de quem está atacando
    const dispositivo = dispositivoConhecido(dispositivos, chaveConta);
    const origem = dispositivo ? `dispositivo:${dispositivo}` : ipLimpo;
    const chaveOrigem = chaveTentativaOrigem(chaveConta, origem);
    // 96 bits sorteados não se adivinham: o reset de senha sempre tira do bloqueio quem está em aparelho novo
    const ignoraBloqueio = ehFormatoSenhaTemporaria(senha);

    if (!ignoraBloqueio && this.limitadorLoginIp.estaBloqueado(origem)) {
      this.logger.warn(formatarLogEstruturado('warn', 'auth.login_ip_bloqueado', { conta: contaResumo, ip: ipLimpo }));
      throw new HttpException(MSG_LOGIN_IP_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
    }
    // Conta antes de conferir a senha, para tentativas paralelas não passarem do limite; o acerto devolve
    this.limitadorLoginIp.registrarFalha(origem);

    const bloqueadas = await this.chavesBloqueadas([chaveOrigem, chaveConta]);
    if (
      !ignoraBloqueio &&
      (bloqueadas.has(chaveOrigem) ||
        (bloqueadas.has(chaveConta) && !dispositivo && !(await this.origemConhecida(codigoNorm, emailNorm, ipLimpo))))
    ) {
      this.logger.warn(formatarLogEstruturado('warn', 'auth.conta_bloqueada', { conta: contaResumo, ip: ipLimpo }));
      throw new HttpException(MSG_CONTA_BLOQUEADA, HttpStatus.TOO_MANY_REQUESTS);
    }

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
      await this.registrarFalhaLogin(chaveOrigem, chaveConta);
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
      await this.registrarFalhaLogin(chaveOrigem, chaveConta);
      this.logger.warn(formatarLogEstruturado('warn', 'auth.login_recusado', { conta: contaResumo, ip: ipLimpo }));
      throw new UnauthorizedException(MSG_LOGIN_INVALIDO);
    }

    this.limitadorLoginIp.desfazerFalha(origem);
    await this.limparFalhasLogin(chaveOrigem, chaveConta);

    const resposta = await this.tenantDb.emTransacao(async (tx) => {
      // a senha foi conferida fora desta transação: se mudou nesse meio-tempo, a sessão nasceria depois da revogação
      const atual = await this.travarUsuario(tx, usuario.id);
      if (atual.senhaHash !== usuario.senhaHash || !atual.ativo) throw new UnauthorizedException(MSG_LOGIN_INVALIDO);
      // quem entrou não precisa mais da senha nova, e um pedido feito por terceiros some da lista do ADMIN
      if (atual.resetSolicitadoEm) {
        await tx.update(usuarios).set({ resetSolicitadoEm: null }).where(eq(usuarios.id, atual.id));
      }
      return this.criarSessao(tx, atual, ipLimpo);
    }, empresa.id);

    this.logger.log(formatarLogEstruturado('info', 'auth.login_ok', { usuarioId: usuario.id, ip: ipLimpo }));
    return { ...resposta, dispositivo: renovarDispositivo(dispositivos, chaveConta) };
  }

  /** Responde antes de procurar a conta: nem o texto, nem o status, nem o tempo dizem se ela existe. */
  pedirResetDeSenha(codigoEmpresa: string, email: string) {
    void this.registrarPedidoDeReset(codigoEmpresa, email).catch((e: unknown) =>
      this.logger.error(
        formatarLogEstruturado('error', 'auth.pedido_reset_falhou', {
          erro: e instanceof Error ? e.message : 'erro desconhecido',
        }),
      ),
    );
    return { message: MSG_PEDIDO_RESET };
  }

  private async registrarPedidoDeReset(codigoEmpresa: string, email: string) {
    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ id: empresas.id })
        .from(empresas)
        .where(and(eq(empresas.codigo, codigoEmpresa), eq(empresas.estado, 'ATIVA')))
        .limit(1),
    );
    if (!empresa) return;

    await this.tenantDb.emTransacao(async (tx) => {
      // a trava faz pedidos paralelos da mesma conta virarem um só
      const [conta] = await tx
        .select()
        .from(usuarios)
        .where(and(eq(usuarios.tenantId, empresa.id), eq(usuarios.email, email), eq(usuarios.ativo, true)))
        .limit(1)
        .for('update');
      if (!conta) return;

      if (conta.perfil === 'ADMIN') {
        const [aberto] = await tx
          .select({ id: suporteRegistros.id })
          .from(suporteRegistros)
          .where(
            and(
              eq(suporteRegistros.tenantId, empresa.id),
              eq(suporteRegistros.autorUsuarioId, conta.id),
              eq(suporteRegistros.assunto, ASSUNTO_ESQUECI_SENHA),
              eq(suporteRegistros.status, 'ABERTO'),
            ),
          )
          .limit(1);
        if (aberto) return;
        await tx.insert(suporteRegistros).values({
          tenantId: empresa.id,
          autorUsuarioId: conta.id,
          tipo: 'SUPORTE',
          assunto: ASSUNTO_ESQUECI_SENHA,
          mensagem:
            `Pedido feito na tela de login, sem autenticação, para a conta ${conta.email}. ` +
            'Confira a identidade da pessoa por outro canal antes de redefinir o acesso.',
        });
      } else {
        if (conta.resetSolicitadoEm) return;
        await tx.update(usuarios).set({ resetSolicitadoEm: new Date() }).where(eq(usuarios.id, conta.id));
      }

      await this.auditoria.registrar(
        {
          tenantId: empresa.id,
          // quem pediu não se identificou: não atribuir à conta
          autorTipo: 'SISTEMA',
          acao: 'RESET_SENHA_SOLICITADO',
          alvoTipo: 'usuario',
          alvoId: String(conta.id),
        },
        tx,
      );
    }, empresa.id);
  }

  async validarToken(token: string, ip = 'desconhecido'): Promise<UsuarioAutenticado> {
    const ipLimpo = sanitizarLogTexto(ip);
    const tokenHash = hashTokenSessao(token);
    if (this.limitadorSessaoIp.estaBloqueado(ipLimpo) && !this.limitadorSessaoIp.conheceSessao(tokenHash)) {
      throw new HttpException(MSG_SESSAO_IP_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
    }

    const analisado = parseTokenSessao(token);
    if (!analisado) {
      this.limitadorSessaoIp.registrarFalha(ipLimpo);
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ id: empresas.id, nome: empresas.nome, estado: empresas.estado })
        .from(empresas)
        .where(eq(empresas.id, analisado.tenantId))
        .limit(1),
    );

    if (!empresa || empresa.estado !== 'ATIVA') {
      this.limitadorSessaoIp.esquecerSessao(tokenHash);
      this.limitadorSessaoIp.registrarFalha(ipLimpo);
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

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
        empresa: empresa.nome,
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
      this.limitadorSessaoIp.esquecerSessao(tokenHash);
      this.limitadorSessaoIp.registrarFalha(ipLimpo);
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    this.limitadorSessaoIp.lembrarSessao(tokenHash);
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

  async trocarSenha(usuario: UsuarioAutenticado, senhaAtual: string, novaSenha: string, ip = '') {
    // Quem só tem a senha não pode trocá-la e derrubar as sessões do dono da conta antes do segundo fator
    if (usuario.mfaAtivo && usuario.mfaPendente && !usuario.trocaSenhaObrigatoria) {
      throw new ForbiddenException({
        message: 'Verificação de segundo fator (MFA) obrigatória.',
        codigo: 'MFA_OBRIGATORIO',
      });
    }

    const ipLimpo = sanitizarLogTexto(ip);
    const usuarioId = usuario.id;

    // bcrypt e HTTP ficam fora de transação para não segurar conexão do pool
    const lido = await this.conferirSenhaDaSessao(usuarioId, senhaAtual);
    if (!lido) throw new BadRequestException('Senha atual incorreta');
    const erro = erroDeSenhaNova(novaSenha);
    if (erro) throw new BadRequestException(erro);
    if (novaSenha === senhaAtual) {
      throw new BadRequestException('A nova senha deve ser diferente da atual');
    }

    let verificacaoIndisponivel = false;
    if (process.env.VERIFICAR_SENHA_VAZADA !== 'false' && process.env.NODE_ENV !== 'test') {
      const erroVazamento = await validarSenhaContraVazamentos(novaSenha, {
        aoIndisponivel: () => {
          verificacaoIndisponivel = true;
        },
      });
      if (erroVazamento) throw new BadRequestException(erroVazamento);
    }

    const novoHash = await hashSenha(novaSenha);

    const resposta = await this.tenantDb.emTransacao(async (tx) => {
      const atual = await this.travarUsuario(tx, usuarioId);
      if (atual.senhaHash !== lido.senhaHash) {
        throw new ConflictException('A senha foi alterada por outra sessão. Entre novamente.');
      }

      await tx
        .update(usuarios)
        .set({
          senhaHash: novoHash,
          trocaSenhaObrigatoria: false,
          senhaTemporariaExpiraEm: null,
        })
        .where(eq(usuarios.id, usuarioId));

      // Derruba todas as sessões abertas do usuário ao trocar a senha
      await tx
        .update(sessoes)
        .set({ revogadaEm: new Date() })
        .where(and(eq(sessoes.usuarioId, usuarioId), isNull(sessoes.revogadaEm)));

      if (verificacaoIndisponivel) {
        await this.auditoria.registrar(
          {
            tenantId: atual.tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'SISTEMA',
            acao: 'SENHA_VAZADA_VERIFICACAO_INDISPONIVEL',
            alvoTipo: 'usuario',
            alvoId: String(usuarioId),
          },
          tx,
        );
      }
      await this.auditarUsuario(tx, usuario, 'SENHA_ALTERADA');

      return this.criarSessao(
        tx,
        { ...atual, senhaHash: novoHash, trocaSenhaObrigatoria: false, senhaTemporariaExpiraEm: null },
        ipLimpo,
      );
    });

    if (verificacaoIndisponivel) {
      this.logger.warn(formatarLogEstruturado('warn', 'auth.senha_vazada_servico_indisponivel', { usuarioId }));
    }
    this.logger.log(formatarLogEstruturado('info', 'auth.senha_alterada', { usuarioId }));
    return resposta;
  }

  async iniciarMfa(usuario: UsuarioAutenticado) {
    // no primeiro acesso do ADMIN a senha acabou de ser conferida; fora dele, sessão furtada não cadastra autenticador
    if (!usuario.mfaPendente) exigirReautenticacaoRecente(usuario);
    return this.gerarSegredoPendente(usuario, (_tx, atual) => {
      if (atual.mfaAtivo) {
        throw new BadRequestException('MFA já está ativo. Use a reconfiguração com reautenticação.');
      }
    });
  }

  async reconfigurarMfa(usuario: UsuarioAutenticado) {
    exigirReautenticacaoRecente(usuario);
    // O autenticador atual continua valendo até a confirmação do novo
    return this.gerarSegredoPendente(usuario, (tx) => this.auditarUsuario(tx, usuario, 'MFA_RECONFIGURACAO_INICIADA'));
  }

  private async gerarSegredoPendente(
    usuario: UsuarioAutenticado,
    antes: (tx: Transacao, atual: LinhaUsuario) => unknown,
  ) {
    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db.select({ codigo: empresas.codigo }).from(empresas).where(eq(empresas.id, usuario.tenantId)).limit(1),
    );
    const segredo = gerarSegredoTotp();

    await this.tenantDb.emTransacao(async (tx) => {
      await antes(tx, await this.travarUsuario(tx, usuario.id));
      await tx
        .update(usuarios)
        .set({ mfaSegredoPendente: protegerSegredoMfa(segredo, usuario.tenantId, usuario.id) })
        .where(eq(usuarios.id, usuario.id));
    });

    return {
      segredo,
      otpauthUri: gerarOtpAuthUri(segredo, usuario.email, empresa?.codigo ?? 'empresa'),
    };
  }

  async confirmarMfa(usuario: UsuarioAutenticado, codigo: string) {
    const { emClaro, hashes } = gerarCodigosRecuperacao(8);

    await this.comBloqueioMfa(usuario.id, async (tx, atual) => {
      // Com MFA ativo, só uma sessão que já passou pelo segundo fator pode trocar de autenticador
      if (atual.mfaAtivo && usuario.mfaPendente) {
        throw new BadRequestException('MFA já está ativo. Use a verificação.');
      }
      if (!atual.mfaSegredoPendente) {
        throw new BadRequestException('Inicie o cadastro de MFA antes de confirmar.');
      }

      const segredo = revelarSegredoMfa(atual.mfaSegredoPendente, atual.tenantId, atual.id);
      const resultado = verificarCodigoTotp(segredo, codigo, null);
      if (!resultado.valido) return false;

      const agora = new Date();
      await tx
        .update(usuarios)
        .set({
          mfaAtivo: true,
          mfaSegredo: protegerSegredoMfa(segredo, atual.tenantId, atual.id),
          mfaSegredoPendente: null,
          mfaUltimoPassoUsado: resultado.passo,
          mfaFalhas: 0,
          mfaBloqueadoAte: null,
          mfaCodigosRecuperacao: hashes,
        })
        .where(eq(usuarios.id, usuario.id));

      // Derruba outras sessões abertas ao trocar MFA (D5)
      await tx
        .update(sessoes)
        .set({ revogadaEm: agora })
        .where(and(eq(sessoes.usuarioId, usuario.id), ne(sessoes.id, usuario.sessaoId), isNull(sessoes.revogadaEm)));
      await tx
        .update(sessoes)
        .set({ mfaVerificadoEm: agora, reautenticadoEm: agora })
        .where(eq(sessoes.id, usuario.sessaoId));

      await this.auditarUsuario(tx, usuario, atual.mfaAtivo ? 'MFA_RECONFIGURADO' : 'MFA_ATIVADO');
      return true;
    });

    return { mfaAtivo: true, codigosRecuperacao: emClaro };
  }

  async verificarMfa(usuario: UsuarioAutenticado, codigo: string) {
    await this.comBloqueioMfa(usuario.id, async (tx, atual) => {
      if (!atual.mfaAtivo || !atual.mfaSegredo) {
        throw new BadRequestException('MFA não está configurado para este usuário.');
      }
      if (!(await this.consumirCodigoTotp(tx, atual, codigo))) return false;

      await tx.update(sessoes).set({ mfaVerificadoEm: new Date() }).where(eq(sessoes.id, usuario.sessaoId));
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
      return true;
    });

    return { ok: true };
  }

  async recuperarMfa(usuario: UsuarioAutenticado, codigoRecuperacao: string) {
    let codigosRestantes = 0;

    await this.comBloqueioMfa(usuario.id, async (tx, atual) => {
      if (!atual.mfaAtivo) {
        throw new BadRequestException('MFA não está configurado para este usuário.');
      }

      const hashInformado = hashCodigoRecuperacao(codigoRecuperacao);
      const indice = atual.mfaCodigosRecuperacao.findIndex((h) => compararEmTempoConstante(h, hashInformado));
      if (indice === -1) return false;

      const restantes = atual.mfaCodigosRecuperacao.filter((_, i) => i !== indice);
      codigosRestantes = restantes.length;

      await tx
        .update(usuarios)
        .set({ mfaCodigosRecuperacao: restantes, mfaFalhas: 0, mfaBloqueadoAte: null })
        .where(eq(usuarios.id, usuario.id));
      await tx.update(sessoes).set({ mfaVerificadoEm: new Date() }).where(eq(sessoes.id, usuario.sessaoId));
      await this.auditarUsuario(tx, usuario, 'MFA_RECUPERACAO_USADA', { codigosRestantes });
      return true;
    });

    return { ok: true, codigosRestantes };
  }

  async reautenticar(usuario: UsuarioAutenticado, senha: string, codigoTotp?: string) {
    const lido = await this.conferirSenhaDaSessao(usuario.id, senha);
    // 400 e não 401: a sessão continua válida, e o proxy do site encerra a sessão em todo 401
    if (!lido) throw new BadRequestException('Senha incorreta.');

    const agora = new Date();
    await this.comBloqueioMfa(usuario.id, async (tx, atual) => {
      if (atual.senhaHash !== lido.senhaHash) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);

      if (atual.mfaAtivo && atual.mfaSegredo) {
        if (!codigoTotp) {
          throw new BadRequestException('Informe o código TOTP para concluir a reautenticação.');
        }
        if (!(await this.consumirCodigoTotp(tx, atual, codigoTotp))) return false;
      } else {
        await tx.update(usuarios).set({ mfaFalhas: 0, mfaBloqueadoAte: null }).where(eq(usuarios.id, atual.id));
      }

      await tx.update(sessoes).set({ reautenticadoEm: agora }).where(eq(sessoes.id, usuario.sessaoId));
      await this.auditarUsuario(tx, usuario, 'REAUTENTICACAO_CONFIRMADA');
      return true;
    });

    return { ok: true, reautenticadoEm: agora.toISOString() };
  }

  private async travarUsuario(tx: Transacao, usuarioId: number): Promise<LinhaUsuario> {
    const [linha] = await tx.select().from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1).for('update');
    if (!linha) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    return linha;
  }

  /**
   * Executa a verificação com a linha do usuário travada (tentativas paralelas contam uma a uma e
   * códigos de uso único valem uma vez). `verificar` devolve false para código errado.
   */
  private async comBloqueioMfa(
    usuarioId: number,
    verificar: (tx: Transacao, atual: LinhaUsuario) => Promise<boolean>,
  ): Promise<void> {
    const desfecho = await this.tenantDb.emTransacao(async (tx) => {
      const atual = await this.travarUsuario(tx, usuarioId);
      if (estaBloqueadoPorFalhas(atual)) return 'BLOQUEADO';
      if (await verificar(tx, atual)) return 'OK';
      // Retorna em vez de lançar para a transação commitar o contador de falhas/bloqueio
      return (await this.registrarFalhaDaSessao(tx, atual)) ? 'BLOQUEADO' : 'INVALIDO';
    });

    if (desfecho === 'BLOQUEADO') throw new HttpException(MSG_MFA_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
    if (desfecho === 'INVALIDO') throw new BadRequestException(MSG_MFA_INVALIDO);
  }

  private async registrarFalhaDaSessao(tx: Transacao, atual: LinhaUsuario): Promise<boolean> {
    const falhas = atual.mfaFalhas + 1;
    const bloqueadoAte = falhas >= MFA_MAX_FALHAS ? new Date(Date.now() + MFA_BLOQUEIO_MS) : null;
    await tx
      .update(usuarios)
      .set({ mfaFalhas: falhas, mfaBloqueadoAte: bloqueadoAte })
      .where(eq(usuarios.id, atual.id));
    return bloqueadoAte !== null;
  }

  private async consumirCodigoTotp(tx: Transacao, atual: LinhaUsuario, codigo: string): Promise<boolean> {
    const segredo = revelarSegredoMfa(atual.mfaSegredo!, atual.tenantId, atual.id);
    const resultado = verificarCodigoTotp(segredo, codigo, atual.mfaUltimoPassoUsado);
    if (!resultado.valido) return false;
    await tx
      .update(usuarios)
      .set({
        mfaSegredo: protegerSegredoMfa(segredo, atual.tenantId, atual.id),
        mfaUltimoPassoUsado: resultado.passo,
        mfaFalhas: 0,
        mfaBloqueadoAte: null,
      })
      .where(eq(usuarios.id, atual.id));
    return true;
  }

  /** Confere a senha de quem já tem sessão, com o mesmo bloqueio por falhas do MFA. Devolve null se estiver errada. */
  private async conferirSenhaDaSessao(usuarioId: number, senha: string): Promise<LinhaUsuario | null> {
    const lido = await this.tenantDb.emTransacao(async (tx) => {
      const [linha] = await tx.select().from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1);
      return linha;
    });
    if (!lido) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);

    let bloqueado = estaBloqueadoPorFalhas(lido);
    if (!bloqueado) {
      if (await confereSenha(senha, lido.senhaHash)) return lido;
      bloqueado = await this.tenantDb.emTransacao(async (tx) =>
        this.registrarFalhaDaSessao(tx, await this.travarUsuario(tx, usuarioId)),
      );
    }
    if (bloqueado) throw new HttpException(MSG_MFA_BLOQUEADO, HttpStatus.TOO_MANY_REQUESTS);
    return null;
  }

  private auditarUsuario(
    tx: Transacao,
    usuario: UsuarioAutenticado,
    acao: string,
    estadoNovo?: Record<string, unknown>,
  ) {
    return this.auditoria.registrar(
      {
        tenantId: usuario.tenantId,
        autorUsuarioId: usuario.id,
        autorTipo: 'USUARIO',
        acao,
        alvoTipo: 'usuario',
        alvoId: String(usuario.id),
        ...(estadoNovo ? { estadoNovo } : {}),
      },
      tx,
    );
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
    this.limitadorSessaoIp.lembrarSessao(tokenHash);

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

  private async chavesBloqueadas(chaves: string[]): Promise<Set<string>> {
    const linhas = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ chave: tentativasLogin.chaveConta })
        .from(tentativasLogin)
        .where(and(inArray(tentativasLogin.chaveConta, chaves), gt(tentativasLogin.bloqueadoAte, new Date()))),
    );
    return new Set(linhas.map((l) => l.chave));
  }

  /** IP de onde esta pessoa já entrou: o bloqueio provocado por terceiros não a deixa para fora. */
  private async origemConhecida(codigoEmpresa: string, email: string, ip: string): Promise<boolean> {
    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db.select({ id: empresas.id }).from(empresas).where(eq(empresas.codigo, codigoEmpresa)).limit(1),
    );
    if (!empresa) return false;
    return this.tenantDb.emTransacao(async (tx) => {
      const [sessao] = await tx
        .select({ id: sessoes.id })
        .from(sessoes)
        .innerJoin(usuarios, and(eq(usuarios.id, sessoes.usuarioId), eq(usuarios.tenantId, sessoes.tenantId)))
        .where(and(eq(sessoes.tenantId, empresa.id), eq(usuarios.email, email), eq(sessoes.ipCriacao, ip)))
        .limit(1);
      return Boolean(sessao);
    }, empresa.id);
  }

  private async registrarFalhaLogin(chaveOrigem: string, chaveConta: string) {
    await this.registrarFalha(chaveOrigem, FALHAS_ORIGEM_PARA_BLOQUEIO);
    await this.registrarFalha(chaveConta, FALHAS_CONTA_PARA_BLOQUEIO);
  }

  private async registrarFalha(chaveConta: string, falhasParaBloqueio: number) {
    const agora = new Date();
    await this.tenantDb.semContextoGlobal((db) =>
      db.transaction(async (tx) => {
        // Incremento no próprio banco: tentativas paralelas somam em vez de gravar o mesmo valor
        const [{ falhas }] = await tx
          .insert(tentativasLogin)
          .values({ chaveConta, falhas: 1, bloqueadoAte: null, atualizadoEm: agora })
          .onConflictDoUpdate({
            target: tentativasLogin.chaveConta,
            set: {
              falhas: sql`CASE WHEN ${lt(tentativasLogin.atualizadoEm, new Date(agora.getTime() - VALIDADE_FALHAS_MS))}
                THEN 1 ELSE ${tentativasLogin.falhas} + 1 END`,
              atualizadoEm: agora,
            },
          })
          .returning({ falhas: tentativasLogin.falhas });

        if (falhas < falhasParaBloqueio) return;
        const duracao = Math.min(BLOQUEIO_BASE_MS * 2 ** (falhas - falhasParaBloqueio), BLOQUEIO_MAX_MS);
        await tx
          .update(tentativasLogin)
          .set({ bloqueadoAte: new Date(agora.getTime() + duracao) })
          .where(eq(tentativasLogin.chaveConta, chaveConta));
      }),
    );
  }

  private async limparFalhasLogin(...chaves: string[]) {
    // Aproveita o login válido para descartar contadores já vencidos de qualquer conta
    const vencidas = new Date(Date.now() - VALIDADE_FALHAS_MS);
    await this.tenantDb.semContextoGlobal((db) =>
      db
        .delete(tentativasLogin)
        .where(or(inArray(tentativasLogin.chaveConta, chaves), lt(tentativasLogin.atualizadoEm, vencidas))),
    );
  }
}
