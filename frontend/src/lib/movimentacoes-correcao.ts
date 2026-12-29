import { FUSO_OPERACAO } from './erros-api';
import type { Cacamba, Movimentacao } from './tipos';

export type AbaMovimentacao =
  'SAIDA_VAZIA' | 'RETORNO_CHEIA' | 'CORRECAO_NF' | 'VENDA_COLETA' | 'RETORNO_COMPRADORA' | 'MOVIMENTACAO_INTERNA';

/** Só organiza a lista (a situação pode ter mudado desde que a tela abriu): quem recusa é a API. */
export function cacambaServeParaAba(aba: AbaMovimentacao, c: Cacamba): boolean {
  switch (aba) {
    case 'SAIDA_VAZIA':
      return c.statusCarga === 'VAZIA' && !c.subcontratada && c.perfilUso !== 'SOMENTE_FIXA';
    case 'RETORNO_CHEIA':
      return c.statusCarga === 'EM_ENCHIMENTO' && !!c.subcontratada;
    case 'CORRECAO_NF':
      return c.bloqueada;
    case 'VENDA_COLETA':
      return (
        !c.subcontratada &&
        !c.bloqueada &&
        c.statusCarga !== 'COLETADA' &&
        !(c.statusCarga === 'VAZIA' && c.perfilUso === 'SOMENTE_FIXA')
      );
    case 'RETORNO_COMPRADORA':
      return c.statusCarga === 'COLETADA';
    case 'MOVIMENTACAO_INTERNA':
      return !c.subcontratada && c.statusCarga !== 'COLETADA';
  }
}

const ABAS_CORRIGIVEIS: ReadonlySet<string> = new Set<AbaMovimentacao>([
  'SAIDA_VAZIA',
  'RETORNO_CHEIA',
  'CORRECAO_NF',
  'VENDA_COLETA',
  'RETORNO_COMPRADORA',
  'MOVIMENTACAO_INTERNA',
]);

export interface DadosFormularioCorrecao {
  aba: AbaMovimentacao;
  cacambaId: string;
  subcontratadaId: string;
  materialId: string;
  localDestinoId: string;
  pesoBrutoKg: string;
  numeroNf: string;
  justificativa: string;
  motorista: string;
  observacao: string;
  dataHora: string;
  taraKg: string;
}

/** ISO para o valor de `datetime-local`, no horário de São Paulo (o da operação, não o do aparelho). */
export function dataHoraParaCampo(iso: string): string {
  return new Date(iso).toLocaleString('sv-SE', { timeZone: FUSO_OPERACAO }).replace(' ', 'T');
}

/** Valor do campo para a API; sem alteração, devolve o instante original (o campo perde os milissegundos). */
export function dataHoraDoCampo(campo: string, original?: string | null): string | undefined {
  if (!campo) return undefined;
  if (original && campo === dataHoraParaCampo(original)) return original;
  return `${campo.length === 16 ? `${campo}:00` : campo}-03:00`;
}

export function prepararFormularioParaCorrecao(m: Movimentacao): DadosFormularioCorrecao | null {
  if (!ABAS_CORRIGIVEIS.has(m.tipoOperacao)) {
    return null;
  }

  return {
    aba: m.tipoOperacao as AbaMovimentacao,
    cacambaId: String(m.cacamba.id),
    subcontratadaId: m.subcontratada ? String(m.subcontratada.id) : '',
    materialId: m.material ? String(m.material.id) : '',
    localDestinoId: m.localDestino ? String(m.localDestino.id) : '',
    pesoBrutoKg: m.pesoBrutoKg ?? '',
    numeroNf: m.numeroNf ?? '',
    justificativa: m.justificativa ?? '',
    motorista: m.motorista ?? '',
    observacao: m.observacao ?? '',
    dataHora: dataHoraParaCampo(m.dataHora),
    taraKg: m.taraKg,
  };
}
