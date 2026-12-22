import { createHash, createHmac, randomBytes } from 'node:crypto';
import { compararEmTempoConstante } from './senha';

const VALIDADE_MS = 180 * 24 * 60 * 60_000;
/** Um computador de pátio é usado por várias pessoas: guarda o comprovante das últimas que entraram nele. */
const MAXIMO_POR_NAVEGADOR = 20;

/** Chave determinística por (empresa, email) sem expor dados em claro na tabela tentativas_login. */
export function chaveTentativaLogin(codigoEmpresa: string, email: string): string {
  const emp = codigoEmpresa.trim().toLowerCase();
  const em = email.trim().toLowerCase();
  return createHash('sha256').update(`${emp}:${em}`).digest('hex');
}

function assinar(chaveConta: string, emitidoEm: string, id: string, cofre: string): string {
  const chave = createHmac('sha256', cofre).update('dispositivo-login').digest();
  return createHmac('sha256', chave).update(`${chaveConta}:${emitidoEm}:${id}`).digest('base64url');
}

/**
 * Identifica o navegador em que esta conta já entrou. Não autentica: só separa a contagem de falhas dele
 * da de terceiros, para que ninguém tranque a pessoa para fora. Sem chave (só fora de produção), fica desligado.
 */
export function dispositivoConhecido(
  comprovantes: unknown,
  chaveConta: string,
  agoraMs = Date.now(),
  cofre = process.env.COFRE_CHAVE_V1?.trim(),
): string | null {
  if (!cofre || typeof comprovantes !== 'string') return null;
  for (const item of comprovantes.split('~').slice(0, MAXIMO_POR_NAVEGADOR)) {
    const [emitidoEm, id, assinatura] = item.split('.');
    if (!emitidoEm || !id || !assinatura) continue;
    if (!compararEmTempoConstante(assinar(chaveConta, emitidoEm, id, cofre), assinatura)) continue;
    if (agoraMs - parseInt(emitidoEm, 36) <= VALIDADE_MS) return id;
  }
  return null;
}

/** Comprovante novo na frente; o desta conta que já existia sai, e os das outras contas ficam. */
export function renovarDispositivo(
  comprovantes: string | undefined,
  chaveConta: string,
  agoraMs = Date.now(),
  cofre = process.env.COFRE_CHAVE_V1?.trim(),
): string | undefined {
  if (!cofre) return undefined;
  const anteriores = (comprovantes ?? '')
    .split('~')
    .filter((c) => /^[\w-]+\.[\w-]+\.[\w-]+$/.test(c) && !dispositivoConhecido(c, chaveConta, agoraMs, cofre));
  const emitidoEm = agoraMs.toString(36);
  const id = randomBytes(12).toString('base64url');
  const novo = `${emitidoEm}.${id}.${assinar(chaveConta, emitidoEm, id, cofre)}`;
  return [novo, ...anteriores].slice(0, MAXIMO_POR_NAVEGADOR).join('~');
}
