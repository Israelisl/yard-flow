import type { ResumoDashboard } from './tipos';

export interface IndicadoresPainel {
  total: number;
  vazias: number;
  emUnidadesExternas: number;
  emPatioInternoFixas: number;
  exibirPatioInternoFixas: boolean;
  cheiasLiberadas: number;
  bloqueadas: number;
  coletadas: number;
}

export function calcularIndicadoresPainel(
  resumo: Pick<
    ResumoDashboard,
    | 'total'
    | 'porStatus'
    | 'bloqueadas'
    | 'emUnidadesExternas'
    | 'emPatioInternoFixas'
    | 'painelPatioInternoAtivo'
    | 'subcontratadas'
  >,
): IndicadoresPainel {
  const vazias = resumo.porStatus.VAZIA ?? 0;
  const emEnchimentoTotal = resumo.porStatus.EM_ENCHIMENTO ?? 0;
  const emUnidadesExternas = resumo.emUnidadesExternas ?? resumo.subcontratadas?.total ?? emEnchimentoTotal;
  const emPatioInternoFixas = resumo.emPatioInternoFixas ?? Math.max(0, emEnchimentoTotal - emUnidadesExternas);
  const exibirPatioInternoFixas = Boolean(resumo.painelPatioInternoAtivo) || emPatioInternoFixas > 0;
  const cheiasTotal = resumo.porStatus.CHEIA_P_VENDA ?? 0;
  const bloqueadas = resumo.bloqueadas ?? 0;
  const cheiasLiberadas = Math.max(0, cheiasTotal - bloqueadas);
  const coletadas = resumo.porStatus.COLETADA ?? 0;

  return {
    total: resumo.total,
    vazias,
    emUnidadesExternas,
    emPatioInternoFixas,
    exibirPatioInternoFixas,
    cheiasLiberadas,
    bloqueadas,
    coletadas,
  };
}
