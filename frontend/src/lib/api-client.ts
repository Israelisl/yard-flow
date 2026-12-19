export const NOME_COOKIE_SESSAO = 'yard_flow_session';

export interface OpcoesCookieSessao {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
}

export function opcoesCookieSessao(producao = process.env.NODE_ENV === 'production'): OpcoesCookieSessao {
  return {
    httpOnly: true,
    secure: producao,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12, // alinhado ao JWT_EXPIRES_IN padrão de 12h
  };
}

export function obterApiUrlServidor(): string {
  const url = process.env.API_URL?.trim();
  return url && url.length > 0 ? url.replace(/\/+$/, '') : 'http://localhost:3000/api';
}

export interface ErroApi {
  statusCode: number;
  message: string | string[];
  codigo?: string;
}

export async function chamarApiServidor<T>(
  caminho: string,
  opcoes: {
    metodo?: 'GET' | 'POST' | 'PATCH';
    token?: string;
    corpo?: unknown;
  } = {},
): Promise<{ ok: true; status: number; dados: T } | { ok: false; status: number; erro: ErroApi }> {
  const { metodo = 'GET', token, corpo } = opcoes;
  const resposta = await fetch(`${obterApiUrlServidor()}${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: 'no-store',
  });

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
