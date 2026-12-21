import { createHash } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, eq } from 'drizzle-orm';
import { empresas, tentativasLogin, usuarios } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { JwtPayload, UsuarioAutenticado } from './auth.types';
import {
  compararEmTempoConstante,
  confereSenha,
  erroDeSenhaNova,
  hashFalso,
  hashSenha,
  impressaoDaSenha,
} from './senha';

export const MSG_LOGIN_INVALIDO = 'Credenciais inválidas';
const MSG_SESSAO_INVALIDA = 'Sessão inválida ou expirada. Faça login novamente';
const MSG_CONTA_BLOQUEADA = 'Muitas tentativas para esta conta. Aguarde antes de tentar novamente.';

export const JWT_ISSUER = 'yard-flow';
export const JWT_AUDIENCE = 'yard-flow-api';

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

  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly jwt: JwtService,
  ) {}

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
      this.logger.warn(`Login recusado: conta ${contaResumo} (ip ${ipLimpo})`);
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
      this.logger.warn(`Login recusado: conta ${contaResumo} (ip ${ipLimpo})`);
      throw new UnauthorizedException(MSG_LOGIN_INVALIDO);
    }

    await this.limparFalhasConta(chaveConta);
    this.logger.log(`Login: usuario #${usuario.id} (ip ${ipLimpo})`);
    return this.montarResposta(usuario);
  }

  async validarToken(token: string): Promise<UsuarioAutenticado> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    if (!Number.isInteger(payload.sub) || typeof payload.tenantId !== 'string' || typeof payload.sv !== 'string') {
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    const [empresa] = await this.tenantDb.semContextoGlobal((db) =>
      db
        .select({ id: empresas.id, estado: empresas.estado })
        .from(empresas)
        .where(eq(empresas.id, payload.tenantId))
        .limit(1),
    );

    if (!empresa || empresa.estado !== 'ATIVA') {
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    const usuario = await this.tenantDb.emTransacao(async (tx) => {
      const [encontrado] = await tx
        .select()
        .from(usuarios)
        .where(and(eq(usuarios.tenantId, empresa.id), eq(usuarios.id, payload.sub)))
        .limit(1);
      return encontrado ?? null;
    }, empresa.id);

    if (!usuario || !usuario.ativo || !compararEmTempoConstante(impressaoDaSenha(usuario.senhaHash), payload.sv)) {
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    return {
      id: usuario.id,
      tenantId: usuario.tenantId,
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
    };
  }

  async trocarSenha(usuarioId: number, senhaAtual: string, novaSenha: string) {
    const atualizado = await this.tenantDb.emTransacao(async (tx) => {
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
      return { ...usuario, senhaHash: novoHash };
    });

    this.logger.log(`Senha alterada: usuario #${atualizado.id}`);
    return this.montarResposta(atualizado);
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
      this.logger.warn(`Login bloqueado por tentativas repetidas: conta ${contaResumo} (ip ${ipLimpo})`);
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

  private async montarResposta(usuario: typeof usuarios.$inferSelect) {
    const payload: JwtPayload = {
      sub: usuario.id,
      tenantId: usuario.tenantId,
      perfil: usuario.perfil,
      sv: impressaoDaSenha(usuario.senhaHash),
    };
    const accessToken = await this.jwt.signAsync(payload);
    const { exp } = this.jwt.decode<{ exp: number }>(accessToken);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiraEm: new Date(exp * 1000).toISOString(),
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        perfil: usuario.perfil,
      },
    };
  }
}
