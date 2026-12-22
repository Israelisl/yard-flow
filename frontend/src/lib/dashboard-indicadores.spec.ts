import { describe, expect, it } from 'vitest';
import { calcularIndicadoresPainel } from './dashboard-indicadores';

describe('calcularIndicadoresPainel', () => {
  it('separa cheias liberadas de bloqueadas para evitar contagem dupla no cenário de seed', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 10,
      bloqueadas: 1,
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
      cheiasLiberadas: 2,
      bloqueadas: 1,
      coletadas: 0,
    });
    expect(
      indicadores.vazias + indicadores.emUnidadesExternas + indicadores.cheiasLiberadas + indicadores.bloqueadas,
    ).toBe(indicadores.total);
  });

  it('mantém todas as cheias como liberadas quando não há bloqueios', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 3,
      bloqueadas: 0,
      porStatus: {
        CHEIA_P_VENDA: 3,
      },
    });

    expect(indicadores.cheiasLiberadas).toBe(3);
    expect(indicadores.bloqueadas).toBe(0);
  });

  it('limita cheias liberadas a zero quando bloqueadas exceder o total de cheias', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 1,
      bloqueadas: 2,
      porStatus: {
        CHEIA_P_VENDA: 1,
      },
    });

    expect(indicadores.cheiasLiberadas).toBe(0);
    expect(indicadores.bloqueadas).toBe(2);
  });

  it('inclui caçambas coletadas para fechar a soma com o total', () => {
    const indicadores = calcularIndicadoresPainel({
      total: 12,
      bloqueadas: 1,
      porStatus: {
        VAZIA: 3,
        EM_ENCHIMENTO: 4,
        CHEIA_P_VENDA: 3,
        COLETADA: 2,
      },
    });

    expect(indicadores.coletadas).toBe(2);
    expect(
      indicadores.vazias +
        indicadores.emUnidadesExternas +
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
      cheiasLiberadas: 0,
      bloqueadas: 0,
      coletadas: 0,
    });
  });
});
