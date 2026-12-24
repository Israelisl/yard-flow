import { createHash, createHmac, randomBytes } from 'node:crypto';
import { type ChavesCofre, lerChavesCofre, versaoAtualCofre } from '../integracoes/sheets/cofre-cripto';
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
 * Aceita as chaves antigas do cofre enquanto estiverem no ambiente; assina só com a mais nova.
 */
export function dispositivoConhecido(
  comprovantes: unknown,
  chaveConta: string,
  agoraMs = Date.now(),
  chaves: ChavesCofre = lerChavesCofre(),
): string | null {
  const cofres = Object.values(chaves);
  if (typeof comprovantes !== 'string') return null;
  for (const item of comprovantes.split('~').slice(0, MAXIMO_POR_NAVEGADOR)) {
    const [emitidoEm, id, assinatura] = item.split('.');
    if (!emitidoEm || !id || !assinatura) continue;
    const confere = (cofre: string) => compararEmTempoConstante(assinar(chaveConta, emitidoEm, id, cofre), assinatura);
    if (!cofres.some(confere)) continue;
    if (agoraMs - parseInt(emitidoEm, 36) <= VALIDADE_MS) return id;
  }
  return null;
}

/** Comprovante novo na frente; o desta conta que já existia sai, e os das outras contas ficam. */
export function renovarDispositivo(
  comprovantes: string | undefined,
  chaveConta: string,
  agoraMs = Date.now(),
  chaves: ChavesCofre = lerChavesCofre(),
): string | undefined {
  const cofre = chaves[versaoAtualCofre(chaves)];
  if (!cofre) return undefined;
  const anteriores = (comprovantes ?? '')
    .split('~')
    .filter((c) => /^[\w-]+\.[\w-]+\.[\w-]+$/.test(c) && !dispositivoConhecido(c, chaveConta, agoraMs, chaves));
  const emitidoEm = agoraMs.toString(36);
  const id = randomBytes(12).toString('base64url');
  const novo = `${emitidoEm}.${id}.${assinar(chaveConta, emitidoEm, id, cofre)}`;
  return [novo, ...anteriores].slice(0, MAXIMO_POR_NAVEGADOR).join('~');
}
