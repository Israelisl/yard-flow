export type PerfilUsuario = 'ADMIN' | 'CONTROLE' | 'LOGISTICA' | 'AUDITOR';

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  empresa?: string;
  trocaSenhaObrigatoria?: boolean;
  mfaAtivo?: boolean;
  mfaPendente?: boolean;
}

export type RotulosPerfis = Partial<Record<PerfilUsuario, string>>;

export interface ItemResumo {
  id: number;
  nome: string;
}

export interface Cacamba {
  id: number;
  numero: string;
  tipoRecipiente: string;
  perfilUso: string;
  taraPadraoKg: string;
  statusCarga: 'VAZIA' | 'EM_ENCHIMENTO' | 'CHEIA_P_VENDA' | 'COLETADA';
  bloqueada: boolean;
  nfPendente: boolean;
  proprietario: ItemResumo;
  local: ItemResumo | null;
  subcontratada: ItemResumo | null;
  materialAtual: ItemResumo | null;
  materialPadrao: ItemResumo | null;
}

export type TipoParceiro = 'UNIDADE_EXTERNA' | 'SUBCONTRATADA' | 'CLIENTE' | 'OPERACAO_EXTERNA';
export type FuncaoLocal = 'VAZIAS_GIRO' | 'FIXAS' | 'CHEIAS_VENDA' | 'MISTO' | 'FORA_OPERACAO';

export interface TransportadoraCadastro {
  id: number;
  nome: string;
  ativo: boolean;
}

export interface CompradoraCadastro {
  id: number;
  nome: string;
  ativo: boolean;
  transportadora: ItemResumo;
  materiais: Array<{ id: number; nome: string; ativo: boolean }>;
}

export interface MaterialCadastro {
  id: number;
  nome: string;
  ativo: boolean;
  compradoraId: number;
  compradora: string;
  permitePoli: boolean;
  materialNaColetaId: number | null;
}

export interface LocalCadastro {
  id: number;
  nome: string;
  funcao: FuncaoLocal;
  ativo: boolean;
}

export interface UnidadeExternaCadastro {
  id: number;
  nome: string;
  tipoParceiro: TipoParceiro;
  ativo: boolean;
}

export interface Movimentacao {
  id: string;
  tipoOperacao: string;
  dataHora: string;
  criadoEm: string;
  cacamba: { id: number; numero: string };
  localOrigem: ItemResumo | null;
  localDestino: ItemResumo | null;
  subcontratada: ItemResumo | null;
  material: ItemResumo | null;
  usuario: ItemResumo;
  motorista: string | null;
  taraKg: string;
  pesoBrutoKg: string | null;
  pesoLiquidoKg: string | null;
  numeroNf: string | null;
  nfPreenchidaPor: ItemResumo | null;
  nfPreenchidaEm: string | null;
  divergenciaPercentual: string | null;
  justificativa: string | null;
  grupoTrocaId: string | null;
  estornaMovimentacaoId: string | null;
  estornada: boolean;
  observacao: string | null;
}

export interface AvisoApi {
  codigo: string;
  mensagem: string;
}

export interface ResumoDashboard {
  total: number;
  porStatus: Record<string, number>;
  bloqueadas: number;
  comparacaoPesoAtiva?: boolean;
  emUnidadesExternas?: number;
  emPatioInternoFixas?: number;
  painelPatioInternoAtivo?: boolean;
  subcontratadas?: { total: number; itens: Array<{ id: number; nome: string; quantidade: number }> };
  porLocal: Array<{ local: ItemResumo; total: number }>;
  porSubcontratada: Array<{ subcontratada: ItemResumo; total: number }>;
}

export interface EstoqueSubcontratadas {
  subcontratadas: Array<{
    id: number;
    nome: string;
    total: number;
    materiais: Array<{ material: string; quantidade: number; cacambas: string[] }>;
  }>;
}

export type AcaoOperacional =
  | 'SAIDA_VAZIA'
  | 'RETORNO_CHEIA'
  | 'CORRECAO_NF'
  | 'VENDA_COLETA'
  | 'PREENCHER_NF_VENDA'
  | 'CORRIGIR_NF_VENDA'
  | 'RETORNO_COMPRADORA'
  | 'MOVIMENTACAO_INTERNA'
  | 'ESTORNO';

const PERFIS_POR_ACAO: Record<AcaoOperacional, readonly PerfilUsuario[]> = {
  SAIDA_VAZIA: ['ADMIN', 'CONTROLE', 'LOGISTICA'],
  RETORNO_CHEIA: ['ADMIN', 'CONTROLE', 'LOGISTICA'],
  CORRECAO_NF: ['ADMIN', 'CONTROLE'],
  VENDA_COLETA: ['ADMIN', 'CONTROLE', 'LOGISTICA'],
  PREENCHER_NF_VENDA: ['ADMIN', 'CONTROLE', 'LOGISTICA'],
  CORRIGIR_NF_VENDA: ['ADMIN', 'CONTROLE'],
  RETORNO_COMPRADORA: ['ADMIN', 'CONTROLE', 'LOGISTICA'],
  MOVIMENTACAO_INTERNA: ['ADMIN', 'CONTROLE', 'LOGISTICA'],
  ESTORNO: ['ADMIN', 'CONTROLE'],
};

/** Mesmos perfis de /relatorios na API. */
export const podeExportar = (perfil: PerfilUsuario) => perfil !== 'LOGISTICA';

export function podeExecutar(perfil: PerfilUsuario, acao: AcaoOperacional): boolean {
  return PERFIS_POR_ACAO[acao].includes(perfil);
}
