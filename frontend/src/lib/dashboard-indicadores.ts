import type { ResumoDashboard } from './tipos';
import { VOCABULARIO } from './vocabulario';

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

export interface CelulaSituacaoPainel {
  chave: string;
  rotulo: string;
  valor: number;
  subtitulo: string;
  cor: string;
  href: string;
  destaquePerigo?: boolean;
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

export function montarCelulasSituacaoPainel(indicadores: IndicadoresPainel): CelulaSituacaoPainel[] {
  const celulas: CelulaSituacaoPainel[] = [
    {
      chave: 'vazias',
      rotulo: 'Vazias no pátio',
      valor: indicadores.vazias,
      subtitulo: 'Disponíveis p/ saída',
      cor: 'var(--ok)',
      href: '/cacambas?statusCarga=VAZIA',
    },
    {
      chave: 'externas',
      rotulo: VOCABULARIO.unidadesExternas,
      valor: indicadores.emUnidadesExternas,
      subtitulo: 'Em giro externo',
      cor: 'var(--info)',
      href: '/cacambas?statusCarga=EM_ENCHIMENTO&onde=UNIDADE_EXTERNA',
    },
  ];

  if (indicadores.exibirPatioInternoFixas) {
    celulas.push({
      chave: 'fixas',
      rotulo: 'Pátio interno / fixas',
      valor: indicadores.emPatioInternoFixas,
      subtitulo: 'Em enchimento nas baias',
      cor: 'var(--accent)',
      href: '/cacambas?statusCarga=EM_ENCHIMENTO&onde=PATIO',
    });
  }

  celulas.push(
    {
      chave: 'cheias',
      rotulo: 'Cheias p/ venda',
      valor: indicadores.cheiasLiberadas,
      subtitulo: 'Liberadas p/ coleta',
      cor: 'var(--warn)',
      href: '/cacambas?statusCarga=CHEIA_P_VENDA&bloqueada=false',
    },
    {
      chave: 'bloqueadas',
      rotulo: 'Bloqueadas',
      valor: indicadores.bloqueadas,
      subtitulo: 'Divergência de NF',
      cor: 'var(--danger)',
      href: '/cacambas?bloqueada=true',
      destaquePerigo: indicadores.bloqueadas > 0,
    },
  );

  return celulas;
}
