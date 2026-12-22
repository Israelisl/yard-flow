import type { ResumoDashboard } from './tipos';

export interface IndicadoresPainel {
  total: number;
  vazias: number;
  emUnidadesExternas: number;
  cheiasLiberadas: number;
  bloqueadas: number;
  coletadas: number;
}

export function calcularIndicadoresPainel(
  resumo: Pick<ResumoDashboard, 'total' | 'porStatus' | 'bloqueadas'>,
): IndicadoresPainel {
  const vazias = resumo.porStatus.VAZIA ?? 0;
  const emUnidadesExternas = resumo.porStatus.EM_ENCHIMENTO ?? 0;
  const cheiasTotal = resumo.porStatus.CHEIA_P_VENDA ?? 0;
  const bloqueadas = resumo.bloqueadas ?? 0;
  const cheiasLiberadas = Math.max(0, cheiasTotal - bloqueadas);
  const coletadas = resumo.porStatus.COLETADA ?? 0;

  return {
    total: resumo.total,
    vazias,
    emUnidadesExternas,
    cheiasLiberadas,
    bloqueadas,
    coletadas,
  };
}
