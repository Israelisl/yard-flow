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
