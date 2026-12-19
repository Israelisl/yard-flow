export function formatarDataPtBr(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(data);
}

export function formatarKgPtBr(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  const numero = Number(valor);
  if (Number.isNaN(numero)) return String(valor);
  return `${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numero)} kg`;
}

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

export async function chamarProxyCliente<T>(
  caminho: string,
  opcoes: { metodo?: 'GET' | 'POST' | 'PATCH'; corpo?: unknown } = {},
): Promise<{ ok: true; status: number; dados: T } | { ok: false; status: number; mensagem: string; codigo?: string }> {
  const { metodo = 'GET', corpo } = opcoes;
  try {
    const resposta = await fetch(`/api/proxy${caminho}`, {
      method: metodo,
      headers: corpo === undefined ? undefined : { 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      cache: 'no-store',
    });

    if (resposta.status === 401 && typeof window !== 'undefined') {
      const destino = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/login?retorno=${destino}`);
      return { ok: false, status: 401, mensagem: 'Sessão expirada. Redirecionando para o login.' };
    }

    const payload = (await resposta.json().catch(() => null)) as { codigo?: string; message?: string | string[] } | T | null;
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
