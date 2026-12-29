import type { Usuario } from './tipos';

export const FUSO_OPERACAO = 'America/Sao_Paulo';

export function formatarDataPtBr(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: FUSO_OPERACAO,
  }).format(data);
}

export function formatarDataSomentePtBr(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: FUSO_OPERACAO }).format(data);
}

const ROTULOS_STATUS_CARGA: Record<string, string> = {
  VAZIA: 'Vazia',
  EM_ENCHIMENTO: 'Em enchimento',
  CHEIA_P_VENDA: 'Cheia p/ venda',
  COLETADA: 'Coletada',
};

export function rotuloStatusCarga(status: string): string {
  return ROTULOS_STATUS_CARGA[status] ?? status;
}

const ROTULOS_TIPO_OPERACAO: Record<string, string> = {
  SAIDA_VAZIA: 'Saída vazia',
  RETORNO_CHEIA: 'Retorno cheia',
  CORRECAO_NF: 'Correção de NF',
  VENDA_COLETA: 'Venda / coleta',
  RETORNO_COMPRADORA: 'Retorno compradora',
  TROCA_FIXA: 'Troca de fixa',
  MOVIMENTACAO_INTERNA: 'Movimentação interna',
  PREENCHER_NF_VENDA: 'NF de venda',
  ESTORNO: 'Estorno',
};

export function rotuloTipoOperacao(tipo: string): string {
  return ROTULOS_TIPO_OPERACAO[tipo] ?? tipo;
}

const ROTULOS_TIPO_PARCEIRO: Record<string, string> = {
  UNIDADE_EXTERNA: 'Unidade externa',
  SUBCONTRATADA: 'Subcontratada',
  CLIENTE: 'Cliente',
  OPERACAO_EXTERNA: 'Operação externa',
};

export function rotuloTipoParceiro(tipo?: string | null): string {
  if (!tipo) return 'Unidade externa';
  return ROTULOS_TIPO_PARCEIRO[tipo] ?? tipo;
}

const ROTULOS_FUNCAO_LOCAL: Record<string, string> = {
  VAZIAS_GIRO: 'Vazias (giro)',
  FIXAS: 'Fixas',
  CHEIAS_VENDA: 'Cheias p/ venda',
  MISTO: 'Misto',
  FORA_OPERACAO: 'Fora de operação',
};

export function rotuloFuncaoLocal(funcao: string): string {
  return ROTULOS_FUNCAO_LOCAL[funcao] ?? funcao;
}

const ROTULOS_TIPO_RECIPIENTE: Record<string, string> = {
  ROLL_ON_RETA: 'Roll-on reta',
  ROLL_ON_ECOLOGICA: 'Roll-on ecológica',
  POLI_CONVENCIONAL: 'Poliguindaste convencional',
  POLI_ECOLOGICA: 'Poliguindaste ecológica',
};

export function rotuloTipoRecipiente(tipo: string): string {
  return ROTULOS_TIPO_RECIPIENTE[tipo] ?? tipo;
}

const ROTULOS_PERFIL_USO: Record<string, string> = {
  GIRO_SUBCONTRATADA: 'Giro (unidade externa)',
  SOMENTE_FIXA: 'Somente fixa',
};

export function rotuloPerfilUso(perfil: string): string {
  return ROTULOS_PERFIL_USO[perfil] ?? perfil;
}

export function formatarKgPtBr(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '-';
  const numero = Number(valor);
  if (Number.isNaN(numero)) return String(valor);
  return `${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numero)} kg`;
}

/** Lê número digitado em pt-BR (ponto de milhar, vírgula decimal); `null` quando não dá para ter certeza. */
export function lerNumeroPtBr(valor: string): number | null {
  const t = valor.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'));
  if (/^\d+([.,]\d{1,2})?$/.test(t)) return Number(t.replace(',', '.'));
  return null;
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

/** Data de hoje (AAAA-MM-DD) em São Paulo: `toISOString` já vira o dia seguinte às 21h. */
export function hojeEmSaoPaulo(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_OPERACAO }).format(agora);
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
