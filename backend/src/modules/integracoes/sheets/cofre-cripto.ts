import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface EnvelopeCifrado {
  credenciaisCifradas: string;
  ivBase64: string;
  authTagBase64: string;
  keyVersion: number;
}

const TAMANHO_CHAVE_BYTES = 32;
const TAMANHO_IV_BYTES = 12; // 96 bits recomendados pelo NIST para AES-GCM

function decodificarChaveHex(chaveHex: string): Buffer {
  const buf = Buffer.from(chaveHex.trim(), 'hex');
  if (buf.length !== TAMANHO_CHAVE_BYTES) {
    throw new Error('Chave mestra do cofre deve ter exatamente 32 bytes (64 caracteres hex).');
  }
  return buf;
}

/**
 * Cifra segredos de integração com AES-256-GCM usando o tenantId como AAD (Associated Authenticated Data),
 * IV aleatório de 96 bits por registro e versão de chave (`keyVersion`).
 */
export function cifrarSegredoEmpresa(
  textoPlano: string,
  tenantId: string,
  chaveHex: string,
  keyVersion = 1,
): EnvelopeCifrado {
  const chave = decodificarChaveHex(chaveHex);
  const iv = randomBytes(TAMANHO_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', chave, iv);
  cipher.setAAD(Buffer.from(tenantId, 'utf8'));

  const cifrado = Buffer.concat([cipher.update(textoPlano, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    credenciaisCifradas: cifrado.toString('base64'),
    ivBase64: iv.toString('base64'),
    authTagBase64: tag.toString('base64'),
    keyVersion,
  };
}

/**
 * Decifra o envelope exigindo a mesma empresa no AAD: copiar ciphertext da empresa A
 * para a empresa B falha na autenticação da tag GCM.
 */
export function decifrarSegredoEmpresa(
  envelope: EnvelopeCifrado,
  tenantId: string,
  chavesPorVersao: Record<number, string>,
): string {
  const chaveHex = chavesPorVersao[envelope.keyVersion];
  if (!chaveHex) {
    throw new Error(`Versão de chave ${envelope.keyVersion} não encontrada no cofre.`);
  }
  const chave = decodificarChaveHex(chaveHex);
  const iv = Buffer.from(envelope.ivBase64, 'base64');
  if (iv.length !== TAMANHO_IV_BYTES) {
    throw new Error('IV inválido no cofre.');
  }
  const tag = Buffer.from(envelope.authTagBase64, 'base64');
  const cifrado = Buffer.from(envelope.credenciaisCifradas, 'base64');

  const decipher = createDecipheriv('aes-256-gcm', chave, iv);
  decipher.setAAD(Buffer.from(tenantId, 'utf8'));
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(cifrado), decipher.final()]).toString('utf8');
}
