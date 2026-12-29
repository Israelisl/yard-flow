import type { Usuario } from './tipos';

export function extrairMensagemErro(payload: unknown, fallback = 'Não foi possível concluir a operação.'): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const obj = payload as { message?: string | string[] };
  if (Array.isArray(obj.message) && obj.message.length > 0) {
    return String(obj.message[0]);
  }
  if (typeof obj.message === 'string' && obj.message.trim().length > 0) {
    return obj.message;
  }
  return fallback;
}

/**
 * Encerra a sessão e abre o login com navegação completa: `router.replace` manteria na memória a conversa e os
 * dados de quem saiu.
 */
export async function encerrarSessao(): Promise<void> {
  const res = await fetch('/api/sessao/logout', { method: 'POST' }).catch(() => null);
  const corpo = res?.ok ? ((await res.json().catch(() => null)) as { revogada?: boolean } | null) : null;
  window.location.assign(corpo?.revogada ? '/login' : '/login?motivo=saida-incompleta');
}

/** Quem está logado; `null` sem sessão ou sem rede. */
export async function buscarUsuarioLogado(): Promise<Usuario | null> {
  try {
    const res = await fetch('/api/sessao/me', { cache: 'no-store' });
    if (!res.ok) return null;
    return ((await res.json()) as { usuario?: Usuario }).usuario ?? null;
  } catch {
    return null;
  }
}

/** Chaves de envios sem resposta confirmada: repetir o mesmo envio usa a mesma chave e não grava em dobro. */
const enviosSemResposta = new Map<string, string>();

function chaveDoEnvio(envio: string): string {
  const existente = enviosSemResposta.get(envio);
  if (existente) return existente;
  // randomUUID só existe em HTTPS ou localhost
  const chave = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  enviosSemResposta.set(envio, chave);
  return chave;
}

export async function chamarProxyCliente<T>(
  caminho: string,
  opcoes: { metodo?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; corpo?: unknown } = {},
): Promise<{ ok: true; status: number; dados: T } | { ok: false; status: number; mensagem: string; codigo?: string }> {
  const { metodo = 'GET', corpo } = opcoes;
  const envio =
    metodo === 'POST' && /^\/(movimentacoes|suporte)\//.test(caminho) ? `${caminho} ${JSON.stringify(corpo)}` : null;
  try {
    const resposta = await fetch(`/api/proxy${caminho}`, {
      method: metodo,
      headers: {
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...(envio ? { 'idempotency-key': chaveDoEnvio(envio) } : {}),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      cache: 'no-store',
    });

    if (envio && resposta.status < 500) enviosSemResposta.delete(envio);

    if (resposta.status === 401 && typeof window !== 'undefined') {
      const destino = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/login?retorno=${destino}&motivo=expirada`);
      return { ok: false, status: 401, mensagem: 'Sessão expirada. Redirecionando para o login.' };
    }

    const payload = (await resposta.json().catch(() => null)) as
      { codigo?: string; message?: string | string[] } | T | null;
    if (resposta.ok) {
      return { ok: true, status: resposta.status, dados: payload as T };
    }
    return {
      ok: false,
      status: resposta.status,
      mensagem: extrairMensagemErro(payload),
      codigo: payload && typeof payload === 'object' && 'codigo' in payload ? payload.codigo : undefined,
    };
  } catch {
    return { ok: false, status: 0, mensagem: 'Sem conexão com o servidor. Verifique sua rede e tente novamente.' };
  }
}
