import { describe, expect, it } from 'vitest';
import { calcularIndicadoresPainel, montarCelulasSituacaoPainel } from './dashboard-indicadores';

describe('calcularIndicadoresPainel', () => {
  it('separa cheias liberadas de bloqueadas para evitar contagem dupla no cenário de seed', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 10,
      bloqueadas: 1,
      emUnidadesExternas: 4,
      emPatioInternoFixas: 0,
      painelPatioInternoAtivo: false,
      porStatus: {
        VAZIA: 3,
        EM_ENCHIMENTO: 4,
        CHEIA_P_VENDA: 3,
        COLETADA: 0,
      },
    });

    expect(indicadores).toEqual({
      total: 10,
      vazias: 3,
      emUnidadesExternas: 4,
      emPatioInternoFixas: 0,
      exibirPatioInternoFixas: false,
      cheiasLiberadas: 2,
      bloqueadas: 1,
      coletadas: 0,
    });
    expect(
      indicadores.vazias +
        indicadores.emUnidadesExternas +
        indicadores.emPatioInternoFixas +
        indicadores.cheiasLiberadas +
        indicadores.bloqueadas,
    ).toBe(indicadores.total);
  });

  it('exibe pátio interno / fixas quando a opção do admin está ativa mesmo com zero', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 10,
      bloqueadas: 1,
      emUnidadesExternas: 4,
      emPatioInternoFixas: 0,
      painelPatioInternoAtivo: true,
      porStatus: { VAZIA: 3, EM_ENCHIMENTO: 4, CHEIA_P_VENDA: 3, COLETADA: 0 },
    });

    expect(indicadores.exibirPatioInternoFixas).toBe(true);
    expect(indicadores.emPatioInternoFixas).toBe(0);
  });

  it('separa fixas no pátio de unidades externas e exibe automaticamente quando houver fixas', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 12,
      bloqueadas: 1,
      emUnidadesExternas: 4,
      emPatioInternoFixas: 2,
      painelPatioInternoAtivo: false,
      porStatus: { VAZIA: 3, EM_ENCHIMENTO: 6, CHEIA_P_VENDA: 3, COLETADA: 0 },
    });

    expect(indicadores.exibirPatioInternoFixas).toBe(true);
    expect(indicadores.emUnidadesExternas).toBe(4);
    expect(indicadores.emPatioInternoFixas).toBe(2);
    expect(
      indicadores.vazias +
        indicadores.emUnidadesExternas +
        indicadores.emPatioInternoFixas +
        indicadores.cheiasLiberadas +
        indicadores.bloqueadas,
    ).toBe(indicadores.total);
  });

  it('deriva fixas internas a partir de EM_ENCHIMENTO menos subcontratadas quando campos novos não vierem', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 6,
      bloqueadas: 0,
      subcontratadas: { total: 4, itens: [] },
      porStatus: { EM_ENCHIMENTO: 6 },
    });

    expect(indicadores.emUnidadesExternas).toBe(4);
    expect(indicadores.emPatioInternoFixas).toBe(2);
    expect(indicadores.exibirPatioInternoFixas).toBe(true);
  });

  it('mantém todas as cheias como liberadas quando não há bloqueios', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 3,
      bloqueadas: 0,
      porStatus: { CHEIA_P_VENDA: 3 },
    });

    expect(indicadores.cheiasLiberadas).toBe(3);
    expect(indicadores.bloqueadas).toBe(0);
  });

  it('limita cheias liberadas a zero quando bloqueadas exceder o total de cheias', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 1,
      bloqueadas: 2,
      porStatus: { CHEIA_P_VENDA: 1 },
    });

    expect(indicadores.cheiasLiberadas).toBe(0);
    expect(indicadores.bloqueadas).toBe(2);
  });

  it('inclui caçambas coletadas para fechar a soma com o total', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 12,
      bloqueadas: 1,
      porStatus: { VAZIA: 3, EM_ENCHIMENTO: 4, CHEIA_P_VENDA: 3, COLETADA: 2 },
    });

    expect(indicadores.coletadas).toBe(2);
    expect(
      indicadores.vazias +
        indicadores.emUnidadesExternas +
        indicadores.emPatioInternoFixas +
        indicadores.cheiasLiberadas +
        indicadores.bloqueadas +
        indicadores.coletadas,
    ).toBe(indicadores.total);
  });

  it('assume zero quando chaves de porStatus estiverem ausentes', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 0,
      bloqueadas: 0,
      porStatus: {},
    });

    expect(indicadores).toEqual({
      total: 0,
      vazias: 0,
      emUnidadesExternas: 0,
      emPatioInternoFixas: 0,
      exibirPatioInternoFixas: false,
      cheiasLiberadas: 0,
      bloqueadas: 0,
      coletadas: 0,
    });
  });
});

describe('montarCelulasSituacaoPainel', () => {
  it('monta 4 células com filtro onde=UNIDADE_EXTERNA quando pátio interno está oculto', () => {
    const celulas = montarCelulasSituacaoPainel({
      total: 10,
      vazias: 3,
      emUnidadesExternas: 4,
      emPatioInternoFixas: 0,
      exibirPatioInternoFixas: false,
      cheiasLiberadas: 2,
      bloqueadas: 1,
      coletadas: 0,
    });

    expect(celulas.map((c) => c.chave)).toEqual(['vazias', 'externas', 'cheias', 'bloqueadas']);
    expect(celulas.find((c) => c.chave === 'externas')?.href).toBe(
      '/cacambas?statusCarga=EM_ENCHIMENTO&onde=UNIDADE_EXTERNA',
    );
    expect(celulas.find((c) => c.chave === 'bloqueadas')?.destaquePerigo).toBe(true);
    expect(celulas.find((c) => c.chave === 'cheias')?.href).toBe('/cacambas?statusCarga=CHEIA_P_VENDA&bloqueada=false');
    expect(celulas.find((c) => c.chave === 'bloqueadas')?.href).toBe('/cacambas?bloqueada=true');
  });

  it('inclui célula de pátio interno com onde=PATIO quando ativo ou maior que zero', () => {
    const celulas = montarCelulasSituacaoPainel({
      total: 12,
      vazias: 3,
      emUnidadesExternas: 4,
      emPatioInternoFixas: 2,
      exibirPatioInternoFixas: true,
      cheiasLiberadas: 3,
      bloqueadas: 0,
      coletadas: 0,
    });

    expect(celulas.map((c) => c.chave)).toEqual(['vazias', 'externas', 'fixas', 'cheias', 'bloqueadas']);
    expect(celulas.find((c) => c.chave === 'fixas')?.href).toBe('/cacambas?statusCarga=EM_ENCHIMENTO&onde=PATIO');
    expect(celulas.find((c) => c.chave === 'bloqueadas')?.destaquePerigo).toBe(false);
  });
});
