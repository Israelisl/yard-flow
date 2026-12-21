import { createHash } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { formatarLogEstruturado } from '../../common/logging/sanitizador-log';
import { empresas, sessoes, tentativasLogin, usuarios } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { UsuarioAutenticado } from './auth.types';
import { confereSenha, erroDeSenhaNova, hashFalso, hashSenha } from './senha';
import { gerarTokenSessao, hashTokenSessao, LimitadorFalhasSessaoIp, parseTokenSessao } from './sessao-token';

export const MSG_LOGIN_INVALIDO = 'Credenciais inválidas';
export const MSG_SESSAO_INVALIDA = 'Sessão inválida ou expirada. Faça login novamente';
const MSG_CONTA_BLOQUEADA = 'Muitas tentativas para esta conta. Aguarde antes de tentar novamente.';
const MSG_SESSAO_IP_BLOQUEADO = 'Muitas tentativas inválidas de sessão. Aguarde antes de tentar novamente.';

export const EXPIRACAO_ABSOLUTA_SESSAO_MS = 12 * 60 * 60 * 1000;
export const EXPIRACAO_INATIVIDADE_SESSAO_MS = 2 * 60 * 60 * 1000;
export const INTERVALO_ATUALIZACAO_ULTIMO_ACESSO_MS = 60_000;

const FALHAS_PARA_BLOQUEIO = 5;
const BLOQUEIO_BASE_MS = 60_000;
const BLOQUEIO_MAX_MS = 15 * 60_000;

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

    if (!usuario || !senhaConfere || !usuario.ativo) {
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
          usuarioId: usuarios.id,
          tenantId: usuarios.tenantId,
          nome: usuarios.nome,
          email: usuarios.email,
          perfil: usuarios.perfil,
          ativo: usuarios.ativo,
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
          .where(and(eq(sessoes.id, linha.sessaoId), sql`${sessoes.ultimoAcessoEm} < now() - interval '60 seconds'`));
      }

      return {
        id: linha.usuarioId,
        tenantId: linha.tenantId,
        sessaoId: linha.sessaoId,
        nome: linha.nome,
        email: linha.email,
        perfil: linha.perfil,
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

      const novoHash = await hashSenha(novaSenha);
      await tx.update(usuarios).set({ senhaHash: novoHash }).where(eq(usuarios.id, usuario.id));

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

      return this.criarSessao(tx, { ...usuario, senhaHash: novoHash }, ipLimpo);
    });

    this.logger.log(formatarLogEstruturado('info', 'auth.senha_alterada', { usuarioId }));
    return resposta;
  }

  private async criarSessao(tx: Transacao, usuario: typeof usuarios.$inferSelect, ipLimpo: string) {
    const accessToken = gerarTokenSessao(usuario.tenantId);
    const tokenHash = hashTokenSessao(accessToken);
    const expiraEm = new Date(Date.now() + EXPIRACAO_ABSOLUTA_SESSAO_MS);

    const [sessao] = await tx
      .insert(sessoes)
      .values({
        tenantId: usuario.tenantId,
        usuarioId: usuario.id,
        tokenHash,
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

    return {
      accessToken,
      tokenType: 'Bearer',
      expiraEm: expiraEm.toISOString(),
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
