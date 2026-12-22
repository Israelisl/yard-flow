import { describe, expect, it } from 'vitest';
import { prepararFormularioParaCorrecao } from './movimentacoes-correcao';
import type { Movimentacao } from './tipos';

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
    });
  });

  it('retorna null para ESTORNO e TROCA_FIXA', () => {
    expect(prepararFormularioParaCorrecao(criarMovBase('ESTORNO'))).toBeNull();
    expect(prepararFormularioParaCorrecao(criarMovBase('TROCA_FIXA'))).toBeNull();
  });
});
