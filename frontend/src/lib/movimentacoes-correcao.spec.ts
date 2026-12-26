import { describe, expect, it } from 'vitest';
import {
  cacambaServeParaAba,
  dataHoraDoCampo,
  dataHoraParaCampo,
  prepararFormularioParaCorrecao,
} from './movimentacoes-correcao';
import type { Cacamba, Movimentacao } from './tipos';

function criarMovBase(tipoOperacao: string): Movimentacao {
  return {
    id: 'mov-1',
    tipoOperacao,
    dataHora: '2026-12-21T12:00:00.000Z',
    criadoEm: '2026-12-21T12:00:00.000Z',
    cacamba: { id: 10, numero: 'R010' },
    localOrigem: { id: 1, nome: 'Pátio Vazias' },
    localDestino: { id: 2, nome: 'Pátio Cheias' },
    subcontratada: { id: 3, nome: 'Unidade Externa 1' },
    material: { id: 4, nome: 'Material 1' },
    usuario: { id: 5, nome: 'Admin' },
    motorista: 'Motorista A',
    taraKg: '2400.00',
    pesoBrutoKg: '5400.00',
    pesoLiquidoKg: '3000.00',
    numeroNf: '12345',
    nfPreenchidaPor: null,
    nfPreenchidaEm: null,
    divergenciaPercentual: null,
    justificativa: 'Divergência conferida',
    grupoTrocaId: null,
    estornaMovimentacaoId: null,
    estornada: false,
    observacao: 'Obs teste',
  };
}

describe('prepararFormularioParaCorrecao', () => {
  it.each([
    'SAIDA_VAZIA',
    'RETORNO_CHEIA',
    'CORRECAO_NF',
    'VENDA_COLETA',
    'RETORNO_COMPRADORA',
    'MOVIMENTACAO_INTERNA',
  ])('mapeia %s para a aba e campos correspondentes', (tipo) => {
    const dados = prepararFormularioParaCorrecao(criarMovBase(tipo));
    expect(dados).toEqual({
      aba: tipo,
      cacambaId: '10',
      subcontratadaId: '3',
      materialId: '4',
      localDestinoId: '2',
      pesoBrutoKg: '5400.00',
      numeroNf: '12345',
      justificativa: 'Divergência conferida',
      motorista: 'Motorista A',
      observacao: 'Obs teste',
      dataHora: '2026-12-21T09:00:00',
      taraKg: '2400.00',
    });
  });

  it('preenche strings vazias quando opcionais são nulos', () => {
    const m = criarMovBase('SAIDA_VAZIA');
    m.subcontratada = null;
    m.material = null;
    m.localDestino = null;
    m.pesoBrutoKg = null;
    m.numeroNf = null;
    m.justificativa = null;
    m.motorista = null;
    m.observacao = null;
    expect(prepararFormularioParaCorrecao(m)).toEqual({
      aba: 'SAIDA_VAZIA',
      cacambaId: '10',
      subcontratadaId: '',
      materialId: '',
      localDestinoId: '',
      pesoBrutoKg: '',
      numeroNf: '',
      justificativa: '',
      motorista: '',
      observacao: '',
      dataHora: '2026-12-21T09:00:00',
      taraKg: '2400.00',
    });
  });

  it('retorna null para ESTORNO e TROCA_FIXA', () => {
    expect(prepararFormularioParaCorrecao(criarMovBase('ESTORNO'))).toBeNull();
    expect(prepararFormularioParaCorrecao(criarMovBase('TROCA_FIXA'))).toBeNull();
  });
});

describe('data e hora do lançamento', () => {
  it('mostra o horário de São Paulo e devolve com fuso', () => {
    expect(dataHoraParaCampo('2026-12-22T01:30:05.000Z')).toBe('2026-12-21T22:30:05');
    expect(dataHoraDoCampo('2026-12-21T22:30:05')).toBe('2026-12-21T22:30:05-03:00');
    // o navegador omite os segundos quando são zero
    expect(dataHoraDoCampo('2026-12-21T22:30')).toBe('2026-12-21T22:30:00-03:00');
    expect(dataHoraDoCampo('')).toBeUndefined();
  });

  it('sem alteração devolve o instante original, com os milissegundos', () => {
    const original = '2026-12-21T12:00:00.750Z';
    expect(dataHoraDoCampo(dataHoraParaCampo(original), original)).toBe(original);
    expect(dataHoraDoCampo('2026-12-21T08:00', original)).toBe('2026-12-21T08:00:00-03:00');
  });
});

describe('cacambaServeParaAba', () => {
  const base = { statusCarga: 'VAZIA', perfilUso: 'GIRO_SUBCONTRATADA', bloqueada: false, subcontratada: null };
  const externa = { subcontratada: { id: 1, nome: 'Unidade A' } };
  const casos: [string, Partial<Cacamba>, string[]][] = [
    ['vazia no pátio', {}, ['SAIDA_VAZIA', 'VENDA_COLETA', 'MOVIMENTACAO_INTERNA']],
    ['fixa vazia', { perfilUso: 'SOMENTE_FIXA' }, ['MOVIMENTACAO_INTERNA']],
    ['em enchimento fora', { statusCarga: 'EM_ENCHIMENTO', ...externa }, ['RETORNO_CHEIA']],
    ['cheia', { statusCarga: 'CHEIA_P_VENDA' }, ['VENDA_COLETA', 'MOVIMENTACAO_INTERNA']],
    ['cheia bloqueada', { statusCarga: 'CHEIA_P_VENDA', bloqueada: true }, ['CORRECAO_NF', 'MOVIMENTACAO_INTERNA']],
    ['coletada', { statusCarga: 'COLETADA' }, ['RETORNO_COMPRADORA']],
  ];
  it.each(casos)('%s', (_nome, mudancas, esperadas) => {
    const abas = [
      'SAIDA_VAZIA',
      'RETORNO_CHEIA',
      'CORRECAO_NF',
      'VENDA_COLETA',
      'RETORNO_COMPRADORA',
      'MOVIMENTACAO_INTERNA',
    ] as const;
    const c = { ...base, ...mudancas } as Cacamba;
    expect(abas.filter((aba) => cacambaServeParaAba(aba, c))).toEqual(esperadas);
  });
});
