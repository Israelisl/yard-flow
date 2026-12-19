export type PerfilUsuario = 'ADMIN' | 'BALANCA' | 'CAMPO';

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
}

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
  local: ItemResumo | null;
  subcontratada: ItemResumo | null;
  materialAtual: ItemResumo | null;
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
  | 'RETORNO_COMPRADORA'
  | 'MOVIMENTACAO_INTERNA'
  | 'ESTORNO';

const PERFIS_POR_ACAO: Record<AcaoOperacional, readonly PerfilUsuario[]> = {
  SAIDA_VAZIA: ['ADMIN', 'BALANCA', 'CAMPO'],
  RETORNO_CHEIA: ['ADMIN', 'BALANCA'],
  CORRECAO_NF: ['ADMIN', 'BALANCA'],
  VENDA_COLETA: ['ADMIN', 'BALANCA'],
  PREENCHER_NF_VENDA: ['ADMIN', 'BALANCA'],
  RETORNO_COMPRADORA: ['ADMIN', 'BALANCA', 'CAMPO'],
  MOVIMENTACAO_INTERNA: ['ADMIN', 'BALANCA', 'CAMPO'],
  ESTORNO: ['ADMIN'],
};

export function podeExecutar(perfil: PerfilUsuario, acao: AcaoOperacional): boolean {
  return PERFIS_POR_ACAO[acao].includes(perfil);
}
