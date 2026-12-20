import { timingSafeEqual } from 'node:crypto';

const HOST_PERMITIDO = 'script.google.com';

export function validarUrlAppsScript(valor: string): URL {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new Error('GOOGLE_APPS_SCRIPT_URL inválida.');
  }
  if (url.protocol !== 'https:') {
    throw new Error('GOOGLE_APPS_SCRIPT_URL deve usar https://.');
  }
  if (url.hostname.toLowerCase() !== HOST_PERMITIDO) {
    throw new Error(`GOOGLE_APPS_SCRIPT_URL deve apontar exclusivamente para ${HOST_PERMITIDO}.`);
  }
  if (url.port && url.port !== '443') {
    throw new Error('GOOGLE_APPS_SCRIPT_URL não permite porta não padrão.');
  }
  if (url.username || url.password) {
    throw new Error('GOOGLE_APPS_SCRIPT_URL não pode conter credenciais na URL.');
  }
  if (!url.pathname.startsWith('/macros/s/')) {
    throw new Error('GOOGLE_APPS_SCRIPT_URL deve apontar para um endpoint /macros/s/.');
  }
  return url;
}

export function validarTokenWebhook(recebido: string | undefined, esperado: string): boolean {
  if (!recebido || !esperado) return false;
  const a = Buffer.from(recebido, 'utf8');
  const b = Buffer.from(esperado, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
