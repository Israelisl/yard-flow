import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuadroSituacaoPainel } from './QuadroSituacaoPainel';

describe('QuadroSituacaoPainel', () => {
  it('renderiza 4 situações sem Pátio interno / fixas quando a opção está desligada', () => {
    const html = renderToStaticMarkup(
      createElement(QuadroSituacaoPainel, {
        indicadores: {
          total: 10,
          vazias: 3,
          emUnidadesExternas: 4,
          emPatioInternoFixas: 0,
          exibirPatioInternoFixas: false,
          cheiasLiberadas: 2,
          bloqueadas: 1,
          coletadas: 0,
        },
        pendencias: { coletasProgramadas: 2, coletadasSemNfVenda: 1 },
      }),
    );

    expect(html).toContain('Total da frota');
    expect(html).toContain('Vazias no pátio');
    expect(html).toContain('Unidades externas');
    expect(html).not.toContain('Pátio interno / fixas');
    expect(html).toContain('Cheias p/ venda');
    expect(html).toContain('Bloqueadas');
    expect(html).toContain('href="/cacambas?statusCarga=VAZIA"');
    expect(html).toContain('href="/programacoes"');
    expect(html).toContain('href="/movimentacoes"');
  });

  it('renderiza 5 situações incluindo Pátio interno / fixas e nota de coletadas quando ativo', () => {
    const html = renderToStaticMarkup(
      createElement(QuadroSituacaoPainel, {
        indicadores: {
          total: 14,
          vazias: 3,
          emUnidadesExternas: 4,
          emPatioInternoFixas: 2,
          exibirPatioInternoFixas: true,
          cheiasLiberadas: 2,
          bloqueadas: 1,
          coletadas: 2,
        },
        pendencias: null,
      }),
    );

    expect(html).toContain('painel-situacoes-grid--5');
    expect(html).toContain('Pátio interno / fixas');
    expect(html).toContain('2 coletadas');
    expect(html).not.toContain('Pendências operacionais');
  });
});
