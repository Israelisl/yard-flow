import type { Movimentacao } from './tipos';

export type AbaMovimentacao =
  | 'SAIDA_VAZIA'
  | 'RETORNO_CHEIA'
  | 'CORRECAO_NF'
  | 'VENDA_COLETA'
  | 'RETORNO_COMPRADORA'
  | 'MOVIMENTACAO_INTERNA';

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
  };
}
