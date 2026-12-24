import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  type ChavesCofre,
  cifrarSegredoEmpresa,
  decifrarSegredoEmpresa,
  lerChavesCofre,
  versaoAtualCofre,
} from '../integracoes/sheets/cofre-cripto';
import { compararEmTempoConstante } from './senha';

const BASE32_ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASSO_TOTP_SEGUNDOS = 30;
const JANELA_PASSOS = 1;

export const VALIDADE_SENHA_TEMPORARIA_MS = 72 * 60 * 60 * 1000;
export const JANELA_REAUTENTICACAO_MS = 5 * 60 * 1000;
export const MFA_MAX_FALHAS = 5;
export const MFA_BLOQUEIO_MS = 15 * 60 * 1000;

export function codificarBase32(bytes: Buffer): string {
  let bits = 0;
  let valor = 0;
  let saida = '';
  for (const b of bytes) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) {
      saida += BASE32_ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    saida += BASE32_ALFABETO[(valor << (5 - bits)) & 31];
  }
  return saida;
}

export function decodificarBase32(entrada: string): Buffer {
  const limpo = entrada.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];
  for (const ch of limpo) {
    const idx = BASE32_ALFABETO.indexOf(ch);
    if (idx === -1) throw new Error('Segredo Base32 inválido.');
    valor = (valor << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function gerarSegredoTotp(): string {
  return codificarBase32(randomBytes(20));
}

export function passoTotpParaTimestamp(timestampMs: number): number {
  return Math.floor(timestampMs / 1000 / PASSO_TOTP_SEGUNDOS);
}

export function gerarCodigoTotpParaPasso(segredoBase32: string, passo: number): string {
  const chave = decodificarBase32(segredoBase32);
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const hmac = createHmac('sha1', chave).update(contador).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binario =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binario % 1_000_000).padStart(6, '0');
}

export function gerarCodigoTotp(segredoBase32: string, timestampMs = Date.now()): string {
  return gerarCodigoTotpParaPasso(segredoBase32, passoTotpParaTimestamp(timestampMs));
}

export function verificarCodigoTotp(
  segredoBase32: string,
  codigoInformado: string,
  ultimoPassoUsado: number | null,
  timestampMs = Date.now(),
): { valido: true; passo: number } | { valido: false } {
  const codigo = codigoInformado.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(codigo)) return { valido: false };

  const passoAtual = passoTotpParaTimestamp(timestampMs);
  for (let delta = -JANELA_PASSOS; delta <= JANELA_PASSOS; delta++) {
    const passo = passoAtual + delta;
    if (ultimoPassoUsado !== null && passo <= ultimoPassoUsado) continue;
    const esperado = gerarCodigoTotpParaPasso(segredoBase32, passo);
    if (compararEmTempoConstante(esperado, codigo)) {
      return { valido: true, passo };
    }
  }
  return { valido: false };
}

const contextoSegredoMfa = (tenantId: string, usuarioId: number) => `${tenantId}:mfa:${usuarioId}`;

/** Versão da chave que cifrou o segredo (`v1:`, `v2:`); 0 para o formato antigo, em claro. */
export function versaoSegredoMfa(gravado: string): number {
  return Number(/^v(\d+):/.exec(gravado)?.[1] ?? 0);
}

/** Cifra o segredo TOTP para gravar no banco; sem chave (só fora de produção, ver env.validation) grava como veio. */
export function protegerSegredoMfa(
  segredo: string,
  tenantId: string,
  usuarioId: number,
  chaves: ChavesCofre = lerChavesCofre(),
): string {
  const versao = versaoAtualCofre(chaves);
  if (!versao) return segredo;
  const e = cifrarSegredoEmpresa(segredo, contextoSegredoMfa(tenantId, usuarioId), chaves[versao], versao);
  return `v${versao}:${e.ivBase64}:${e.authTagBase64}:${e.credenciaisCifradas}`;
}

/** Aceita o formato antigo em claro: ele é regravado cifrado na próxima verificação válida. */
export function revelarSegredoMfa(
  gravado: string,
  tenantId: string,
  usuarioId: number,
  chaves: ChavesCofre = lerChavesCofre(),
): string {
  const keyVersion = versaoSegredoMfa(gravado);
  if (!keyVersion) return gravado;
  const [, ivBase64, authTagBase64, credenciaisCifradas] = gravado.split(':');
  return decifrarSegredoEmpresa(
    { ivBase64, authTagBase64, credenciaisCifradas, keyVersion },
    contextoSegredoMfa(tenantId, usuarioId),
    chaves,
  );
}

export function gerarOtpAuthUri(segredoBase32: string, email: string, codigoEmpresa: string): string {
  const conta = encodeURIComponent(`${codigoEmpresa}:${email}`);
  return `otpauth://totp/YardFlow:${conta}?secret=${segredoBase32}&issuer=YardFlow&digits=6&period=30`;
}

export function gerarSenhaTemporaria(): string {
  // 18 bytes base64url (~24 chars) garante alta entropia e atende 12..72 bytes do bcrypt
  return `Yf#${randomBytes(12).toString('base64url')}`;
}

export const ehFormatoSenhaTemporaria = (senha: string) => /^Yf#[\w-]{16}$/.test(senha);

export function normalizarCodigoRecuperacao(codigo: string): string {
  return codigo
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function hashCodigoRecuperacao(codigo: string): string {
  return createHash('sha256').update(normalizarCodigoRecuperacao(codigo)).digest('hex');
}

export function gerarCodigosRecuperacao(quantidade = 8): { emClaro: string[]; hashes: string[] } {
  const emClaro: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < quantidade; i++) {
    // 80 bits: o hash gravado não tem sal, então o código precisa resistir a força bruta fora do sistema
    const formatado = randomBytes(10).toString('hex').toUpperCase().match(/.{4}/g)!.join('-');
    emClaro.push(formatado);
    hashes.push(hashCodigoRecuperacao(formatado));
  }
  return { emClaro, hashes };
}
