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

/** Data de hoje (AAAA-MM-DD) em São Paulo: `toISOString` já vira o dia seguinte às 21h. */
export function hojeEmSaoPaulo(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_OPERACAO }).format(agora);
}
