import type { TipoParceiro } from './tipos';

// Vocabulário central de rótulos da interface para manter o produto neutro
// em qualquer operação de caçambas roll-on e poliguindaste.
export const VOCABULARIO = {
  unidadeExterna: 'Unidade externa',
  unidadesExternas: 'Unidades externas',
  unidadeExternaMin: 'unidade externa',
  unidadesExternasMin: 'unidades externas',
} as const;

export const TIPOS_PARCEIRO: TipoParceiro[] = ['UNIDADE_EXTERNA', 'SUBCONTRATADA', 'CLIENTE', 'OPERACAO_EXTERNA'];

/** Rótulo de cada consulta pronta do chat. */
export const ROTULOS_FERRAMENTA: Record<string, string> = {
  RESUMO_GERAL: 'Resumo geral',
  CACAMBAS_BLOQUEADAS: 'Bloqueadas por NF',
  MAIS_TEMPO_FORA: 'Há mais tempo fora',
  ESTOQUE_EXTERNO: `Estoque em ${VOCABULARIO.unidadesExternasMin}`,
  CACAMBAS_VAZIAS: 'Caçambas vazias',
  CACAMBAS_CHEIAS: 'Cheias para venda',
  COLETAS_PROGRAMADAS: 'Coletas programadas',
  PARADAS_HA_MAIS_DE_N_DIAS: 'Paradas há mais dias',
  COLETADAS_SEM_NF_VENDA: 'Coletadas sem NF de venda',
};
