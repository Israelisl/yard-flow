import { createHash, randomBytes } from 'node:crypto';

export const TAMANHO_TOKEN_SESSAO = 80;

// UUID (36 chars) + '.' + 32 bytes em base64url (43 chars) = 80 caracteres exatos
const TOKEN_SESSAO_REGEX = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

export interface TokenSessaoAnalisado {
  tenantId: string;
  segredo: string;
}

export function gerarTokenSessao(tenantId: string): string {
  const segredo = randomBytes(32).toString('base64url');
  return `${tenantId.toLowerCase()}.${segredo}`;
}

export function parseTokenSessao(token: string): TokenSessaoAnalisado | null {
  if (typeof token !== 'string' || token.length !== TAMANHO_TOKEN_SESSAO) {
    return null;
  }
  const match = TOKEN_SESSAO_REGEX.exec(token);
  if (!match) return null;
  return { tenantId: match[1], segredo: match[2] };
}

export function hashTokenSessao(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Limitador em memória por IP para falhas 401 de login e de validação de sessão,
 * verificado antes de abrir transação no Postgres para conter tokens bem formados gerados em massa.
 */
export class LimitadorFalhasSessaoIp {
  static readonly MAXIMO_IPS = 10_000;
  private readonly registros = new Map<string, { falhas: number; expiraEm: number }>();

  /** Sessões já aceitas: seguem passando quando outro aparelho da mesma rede estoura o limite do IP. */
  private readonly sessoesConhecidas = new Set<string>();

  constructor(
    private readonly limite = 20,
    private readonly janelaMs = 60_000,
  ) {}

  estaBloqueado(ip: string, agora = Date.now()): boolean {
    const chave = ip.trim() || 'desconhecido';
    const reg = this.registros.get(chave);
    if (!reg) return false;
    if (reg.expiraEm <= agora) {
      this.registros.delete(chave);
      return false;
    }
    return reg.falhas >= this.limite;
  }

  conheceSessao(tokenHash: string): boolean {
    return this.sessoesConhecidas.has(tokenHash);
  }

  lembrarSessao(tokenHash: string): void {
    // reinserir deixa no início a sessão usada há mais tempo, que é a que sai no teto
    this.sessoesConhecidas.delete(tokenHash);
    if (this.sessoesConhecidas.size >= LimitadorFalhasSessaoIp.MAXIMO_IPS) {
      this.sessoesConhecidas.delete(this.sessoesConhecidas.values().next().value!);
    }
    this.sessoesConhecidas.add(tokenHash);
  }

  esquecerSessao(tokenHash: string): void {
    this.sessoesConhecidas.delete(tokenHash);
  }

  registrarFalha(ip: string, agora = Date.now()): void {
    const chave = ip.trim() || 'desconhecido';
    const reg = this.registros.get(chave);
    if (!reg || reg.expiraEm <= agora) {
      // reinserir mantém o Map em ordem de expiração: no teto, sai só o registro mais antigo
      this.registros.delete(chave);
      if (this.registros.size >= LimitadorFalhasSessaoIp.MAXIMO_IPS) {
        this.registros.delete(this.registros.keys().next().value!);
      }
      this.registros.set(chave, { falhas: 1, expiraEm: agora + this.janelaMs });
      return;
    }
    reg.falhas += 1;
  }

  /** Devolve a falha contada antes de saber o resultado. */
  desfazerFalha(ip: string): void {
    const reg = this.registros.get(ip.trim() || 'desconhecido');
    if (reg && reg.falhas > 0) reg.falhas -= 1;
  }

  limpar(): void {
    this.registros.clear();
    this.sessoesConhecidas.clear();
  }
}
