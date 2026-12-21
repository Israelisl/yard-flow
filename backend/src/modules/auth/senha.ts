import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import * as bcrypt from 'bcryptjs';

/** Custo do bcrypt: 12 ≈ 250 ms por verificação, bom contra força bruta. */
const CUSTO_BCRYPT = 12;
export const SENHA_MIN_CARACTERES = 12;
/** O bcrypt só usa os primeiros 72 BYTES da senha; acima disso o resto seria ignorado. */
export const SENHA_MAX_BYTES = 72;

export function hashSenha(senha: string): Promise<string> {
  return bcrypt.hash(senha, CUSTO_BCRYPT);
}

export async function confereSenha(senha: string, hash: string): Promise<boolean> {
  if (Buffer.byteLength(senha, 'utf8') > SENHA_MAX_BYTES) return false;
  return bcrypt.compare(senha, hash);
}

/** Hash de uma senha que ninguém conhece: usado para gastar o mesmo tempo quando o e-mail não existe. */
export function hashFalso(): string {
  return bcrypt.hashSync(randomBytes(16).toString('hex'), CUSTO_BCRYPT);
}

/** Devolve a mensagem de erro, ou null se a senha nova é aceitável. */
export function erroDeSenhaNova(senha: string): string | null {
  if (senha.length < SENHA_MIN_CARACTERES) {
    return `A senha deve ter pelo menos ${SENHA_MIN_CARACTERES} caracteres`;
  }
  if (Buffer.byteLength(senha, 'utf8') > SENHA_MAX_BYTES) {
    return `A senha deve ter no máximo ${SENHA_MAX_BYTES} bytes (acentos contam em dobro)`;
  }
  return null;
}

/** Senha temporária aleatória (16 caracteres, ~96 bits) para o script de criação de usuário. */
export function gerarSenhaTemporaria(): string {
  return randomBytes(12).toString('base64url');
}

/**
 * Impressão digital do hash da senha. Vai no token: se a senha mudar,
 * a impressão muda e todos os tokens antigos deixam de valer.
 */
export function impressaoDaSenha(senhaHash: string): string {
  return createHash('sha256').update(senhaHash).digest('base64url').slice(0, 16);
}

export function compararEmTempoConstante(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export type StatusSenhaVazada = 'VAZADA' | 'LIMPA' | 'INDISPONIVEL';

/**
 * Consulta o serviço Pwned Passwords por k-anonymity:
 * envia apenas os 5 primeiros caracteres do SHA-1 da senha com Add-Padding e timeout curto.
 * A senha em claro e o hash completo nunca saem do servidor.
 */
export async function verificarSenhaVazada(
  senha: string,
  opcoes: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<StatusSenhaVazada> {
  const sha1 = createHash('sha1').update(senha, 'utf8').digest('hex').toUpperCase();
  const prefixo = sha1.slice(0, 5);
  const sufixo = sha1.slice(5);
  const fetchFn = opcoes.fetchFn ?? fetch;
  const timeoutMs = opcoes.timeoutMs ?? 2500;

  try {
    const res = await fetchFn(`https://api.pwnedpasswords.com/range/${prefixo}`, {
      method: 'GET',
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return 'INDISPONIVEL';

    const corpo = await res.text();
    for (const linha of corpo.split(/\r?\n/)) {
      const [hashSufixo, contagemStr] = linha.trim().split(':');
      if (hashSufixo?.toUpperCase() === sufixo && Number(contagemStr) > 0) {
        return 'VAZADA';
      }
    }
    return 'LIMPA';
  } catch {
    return 'INDISPONIVEL';
  }
}

export async function validarSenhaContraVazamentos(
  senha: string,
  opcoes: {
    aoIndisponivel: () => Promise<void> | void;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<string | null> {
  const status = await verificarSenhaVazada(senha, opcoes);
  if (status === 'VAZADA') {
    return 'Esta senha apareceu em vazamentos conhecidos. Escolha outra senha.';
  }
  if (status === 'INDISPONIVEL') {
    await opcoes.aoIndisponivel();
  }
  return null;
}
