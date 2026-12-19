import { createHash } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { DRIZZLE, Database } from '../../db/db.module';
import { usuarios } from '../../db/schema';
import { JwtPayload, UsuarioAutenticado } from './auth.types';
import {
  compararEmTempoConstante,
  confereSenha,
  erroDeSenhaNova,
  hashFalso,
  hashSenha,
  impressaoDaSenha,
} from './senha';

const MSG_LOGIN_INVALIDO = 'E-mail ou senha inválidos';
const MSG_SESSAO_INVALIDA = 'Sessão inválida ou expirada. Faça login novamente';
const MSG_CONTA_BLOQUEADA = 'Muitas tentativas para esta conta. Aguarde antes de tentar novamente.';

export const JWT_ISSUER = 'yard-flow';
export const JWT_AUDIENCE = 'yard-flow-api';

const FALHAS_PARA_BLOQUEIO = 5;
const BLOQUEIO_BASE_MS = 60_000;
const BLOQUEIO_MAX_MS = 15 * 60_000;
const MAX_ENTRADAS_BLOQUEIO = 5_000;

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

type EstadoFalhas = { falhas: number; bloqueadoAte: number };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly hashParaEmailInexistente = hashFalso();
  private readonly falhasPorConta = new Map<string, EstadoFalhas>();

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, senha: string, ip: string) {
    const contaHash = resumoLogEmail(email);
    const ipLimpo = sanitizarLogTexto(ip);
    this.verificarBloqueioConta(contaHash, ipLimpo);

    const [usuario] = await this.db.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);

    const senhaConfere = await confereSenha(senha, usuario?.senhaHash ?? this.hashParaEmailInexistente);

    if (!usuario || !senhaConfere || !usuario.ativo) {
      this.registrarFalhaConta(contaHash);
      this.logger.warn(`Login recusado: conta ${contaHash} (ip ${ipLimpo})`);
      throw new UnauthorizedException(MSG_LOGIN_INVALIDO);
    }

    this.falhasPorConta.delete(contaHash);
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

    if (!Number.isInteger(payload.sub) || typeof payload.sv !== 'string') {
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    const [usuario] = await this.db.select().from(usuarios).where(eq(usuarios.id, payload.sub)).limit(1);

    if (!usuario || !usuario.ativo || !compararEmTempoConstante(impressaoDaSenha(usuario.senhaHash), payload.sv)) {
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }

    return {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
    };
  }

  async trocarSenha(usuarioId: number, senhaAtual: string, novaSenha: string) {
    const [usuario] = await this.db.select().from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1);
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
    await this.db.update(usuarios).set({ senhaHash: novoHash }).where(eq(usuarios.id, usuario.id));
    this.logger.log(`Senha alterada: usuario #${usuario.id}`);

    return this.montarResposta({ ...usuario, senhaHash: novoHash });
  }

  private verificarBloqueioConta(contaHash: string, ipLimpo: string) {
    const estado = this.falhasPorConta.get(contaHash);
    if (estado && estado.bloqueadoAte > Date.now()) {
      this.logger.warn(`Login bloqueado por tentativas repetidas: conta ${contaHash} (ip ${ipLimpo})`);
      throw new HttpException(MSG_CONTA_BLOQUEADA, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private registrarFalhaConta(contaHash: string) {
    if (this.falhasPorConta.size >= MAX_ENTRADAS_BLOQUEIO && !this.falhasPorConta.has(contaHash)) {
      const primeiraChave = this.falhasPorConta.keys().next().value;
      if (primeiraChave) this.falhasPorConta.delete(primeiraChave);
    }
    const atual = this.falhasPorConta.get(contaHash) ?? { falhas: 0, bloqueadoAte: 0 };
    const falhas = atual.falhas + 1;
    let bloqueadoAte = 0;
    if (falhas >= FALHAS_PARA_BLOQUEIO) {
      const expoente = falhas - FALHAS_PARA_BLOQUEIO;
      const duracao = Math.min(BLOQUEIO_BASE_MS * 2 ** expoente, BLOQUEIO_MAX_MS);
      bloqueadoAte = Date.now() + duracao;
    }
    this.falhasPorConta.set(contaHash, { falhas, bloqueadoAte });
  }

  private async montarResposta(usuario: typeof usuarios.$inferSelect) {
    const payload: JwtPayload = {
      sub: usuario.id,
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
