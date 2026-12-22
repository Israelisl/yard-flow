import Link from 'next/link';
import type { IndicadoresPainel } from '@/lib/dashboard-indicadores';
import { VOCABULARIO } from '@/lib/vocabulario';

interface CelulaSituacao {
  chave: string;
  rotulo: string;
  valor: number;
  subtitulo: string;
  cor: string;
  href: string;
  destaquePerigo?: boolean;
}

export function QuadroSituacaoPainel({
  indicadores,
  pendencias,
}: {
  indicadores: IndicadoresPainel;
  pendencias: { coletasProgramadas: number; coletadasSemNfVenda: number } | null;
}) {
  const celulas: CelulaSituacao[] = [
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
      href: '/cacambas?statusCarga=EM_ENCHIMENTO',
    },
  ];

  if (indicadores.exibirPatioInternoFixas) {
    celulas.push({
      chave: 'fixas',
      rotulo: 'Pátio interno / fixas',
      valor: indicadores.emPatioInternoFixas,
      subtitulo: 'Em enchimento nas baias',
      cor: 'var(--accent)',
      href: '/cacambas?statusCarga=EM_ENCHIMENTO',
    });
  }

  celulas.push(
    {
      chave: 'cheias',
      rotulo: 'Cheias p/ venda',
      valor: indicadores.cheiasLiberadas,
      subtitulo: 'Liberadas p/ coleta',
      cor: 'var(--warn)',
      href: '/cacambas?statusCarga=CHEIA_P_VENDA',
    },
    {
      chave: 'bloqueadas',
      rotulo: 'Bloqueadas',
      valor: indicadores.bloqueadas,
      subtitulo: 'Divergência de NF',
      cor: 'var(--danger)',
      href: '/cacambas?statusCarga=CHEIA_P_VENDA',
      destaquePerigo: indicadores.bloqueadas > 0,
    },
  );

  const subtituloTotal =
    indicadores.coletadas > 0
      ? `Caçambas cadastradas (${indicadores.coletadas} ${indicadores.coletadas === 1 ? 'coletada' : 'coletadas'})`
      : 'Caçambas cadastradas';

  const segmentosBarra = celulas.filter((c) => c.valor > 0);
  const baseBarra = Math.max(
    indicadores.total,
    segmentosBarra.reduce((soma, s) => soma + s.valor, 0),
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <section aria-label="Resumo por situação" className="painel-quadro">
        <div className="painel-total-col">
          <span className="painel-kicker">Total da frota</span>
          <p className="mono painel-total-valor">{indicadores.total}</p>
          <p className="painel-sub">{subtituloTotal}</p>
          <div className="painel-barra-frota" aria-hidden="true">
            {baseBarra > 0
              ? segmentosBarra.map((seg) => (
                  <span
                    key={seg.chave}
                    style={{
                      width: `${(seg.valor / baseBarra) * 100}%`,
                      background: seg.cor,
                    }}
                  />
                ))
              : null}
          </div>
        </div>

        <div
          className={
            indicadores.exibirPatioInternoFixas
              ? 'painel-situacoes-grid painel-situacoes-grid--5'
              : 'painel-situacoes-grid'
          }
        >
          {celulas.map((celula) => (
            <Link key={celula.chave} href={celula.href} className="painel-celula">
              <span className="painel-celula-topo">
                <span className="painel-dot" style={{ background: celula.cor }} aria-hidden="true" />
                <span className="painel-kicker">{celula.rotulo}</span>
              </span>
              <span
                className="mono painel-valor"
                style={celula.destaquePerigo ? { color: 'var(--danger)' } : undefined}
              >
                {celula.valor}
              </span>
              <span className="painel-sub">{celula.subtitulo}</span>
            </Link>
          ))}
          {celulas.length === 5 ? <div className="painel-celula-vazia" aria-hidden="true" /> : null}
        </div>
      </section>

      {pendencias ? (
        <section aria-label="Pendências operacionais" className="painel-pendencias-faixa">
          <Link href="/programacoes" className="painel-pendencia-item">
            <span>
              <span className="painel-kicker">Programações</span>
              <span className="painel-sub" style={{ display: 'block' }}>
                Coletas agendadas
              </span>
            </span>
            <span className="mono painel-pendencia-valor">{pendencias.coletasProgramadas}</span>
          </Link>
          <Link href="/movimentacoes" className="painel-pendencia-item">
            <span>
              <span className="painel-kicker">NF de venda</span>
              <span className="painel-sub" style={{ display: 'block' }}>
                Coletadas aguardando número de NF
              </span>
            </span>
            <span className="mono painel-pendencia-valor">{pendencias.coletadasSemNfVenda}</span>
          </Link>
        </section>
      ) : null}
    </div>
  );
}
