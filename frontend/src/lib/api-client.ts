export const NOME_COOKIE_SESSAO_DEV = 'yard_flow_session';
export const NOME_COOKIE_SESSAO_HOST = '__Host-yard_flow_session';

export const CABECALHOS_PRIVADOS = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
} as const;

export interface OpcoesCookieSessao {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
}

export function usarCookieSeguro(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' || env.COOKIE_SECURE === 'true';
}

export function nomeCookieSessao(seguro = usarCookieSeguro()): string {
  return seguro ? NOME_COOKIE_SESSAO_HOST : NOME_COOKIE_SESSAO_DEV;
}

export function opcoesCookieSessao(seguro = usarCookieSeguro()): OpcoesCookieSessao {
  // Sem atributo domain: requisito obrigatório do prefixo __Host- em HTTPS (incluindo Tailscale HTTPS)
  return {
    httpOnly: true,
    secure: seguro,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  };
}

/** Só o último salto vem do proxy de borda; os anteriores e o x-real-ip podem ser forjados pelo cliente. */
export function extrairIpCliente(headers: Pick<Headers, 'get'>): string | undefined {
  return headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || undefined;
}

export function obterApiUrlServidor(): string {
  const url = process.env.API_URL?.trim();
  if (url) return url.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') throw new Error('API_URL é obrigatória em produção.');
  return 'http://localhost:3000/api';
}

export interface ErroApi {
  statusCode: number;
  message: string | string[];
  codigo?: string;
}

/** API fora do ar vira resposta 503, para a tela avisar em vez de quebrar. */
export const ERRO_API_INDISPONIVEL: ErroApi = {
  statusCode: 503,
  message: 'Sistema temporariamente indisponível. Tente novamente em instantes.',
  codigo: 'API_INDISPONIVEL',
};

/** Só 401 e 403 dizem algo sobre a sessão; qualquer outro erro é da API e não deve deslogar ninguém. */
export function sessaoRecusada(status: number): boolean {
  return status === 401 || status === 403;
}

export async function chamarApiServidor<T>(
  caminho: string,
  opcoes: {
    metodo?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    token?: string;
    corpo?: unknown;
    ipCliente?: string;
  } = {},
): Promise<{ ok: true; status: number; dados: T } | { ok: false; status: number; erro: ErroApi }> {
  const { metodo = 'GET', token, corpo, ipCliente } = opcoes;
  const url = `${obterApiUrlServidor()}${caminho}`;
  const resposta = await fetch(url, {
    method: metodo,
    headers: {
      ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(ipCliente ? { 'x-forwarded-for': ipCliente } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: 'no-store',
  }).catch(() => null);
  if (!resposta) return { ok: false, status: 503, erro: ERRO_API_INDISPONIVEL };

  const payload = (await resposta.json().catch(() => null)) as T | ErroApi | null;
  if (resposta.ok) {
    return { ok: true, status: resposta.status, dados: payload as T };
  }
  return {
    ok: false,
    status: resposta.status,
    erro: (payload as ErroApi | null) ?? { statusCode: resposta.status, message: 'Erro ao comunicar com a API.' },
  };
}
