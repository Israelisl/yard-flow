import { describe, expect, it } from 'vitest';
import { avaliarCorrecaoNf, type EntradaCorrecaoNf } from './correcao-nf.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';

const AGORA = new Date('2026-11-02T14:00:00.000Z');

function entrada(
  mudancas: {
    cacamba?: Partial<EntradaCorrecaoNf['cacamba']>;
    origem?: Partial<NonNullable<EntradaCorrecaoNf['origem']>> | null;
    correcao?: Partial<EntradaCorrecaoNf['correcao']>;
    justificativa?: string | null;
    toleranciaPercent?: number | null;
    dataHora?: Date;
    dataUltimaMovimentacao?: Date | null;
  } = {},
): EntradaCorrecaoNf {
  return {
    cacamba: { numero: 'R010', statusCarga: 'CHEIA_P_VENDA', bloqueada: true, ...mudancas.cacamba },
    origem:
      mudancas.origem === null
        ? null
        : { pesoBrutoKg: 13430, taraKg: 2430, numeroNf: 'NF-1001', pesoNfKg: 10000, ...mudancas.origem },
    correcao: { numeroNf: null, pesoNfKg: 10800, ...mudancas.correcao },
    justificativa: mudancas.justificativa ?? null,
    toleranciaPercent: mudancas.toleranciaPercent === undefined ? 4 : mudancas.toleranciaPercent,
    agora: AGORA,
    dataHora: mudancas.dataHora ?? AGORA,
    dataUltimaMovimentacao: mudancas.dataUltimaMovimentacao ?? null,
  };
}

/** Os testes de recusa só olham a violação; os de sucesso, o resultado. */
const violacao = (e: EntradaCorrecaoNf) => avaliarCorrecaoNf(e).violacao;
const resultado = (e: EntradaCorrecaoNf) => {
  const r = avaliarCorrecaoNf(e);
  if (!r.resultado) throw new Error(`Deveria ter sido aceita, mas veio: ${r.violacao?.codigo}`);
  return r.resultado;
};

describe('avaliarCorrecaoNf', () => {
  describe('quando a nova divergência fica dentro da tolerância', () => {
    it('libera a caçamba e devolve a NF corrigida com a divergência recalculada', () => {
      expect(avaliarCorrecaoNf(entrada())).toEqual({
        resultado: {
          numeroNf: 'NF-1001', // o número não foi informado: continua o mesmo
          pesoNfKg: 10800,
          pesoLiquidoKg: 11000, // a pesagem não muda
          divergenciaPercentual: 1.85,
          bloqueada: false,
          avisos: [
            {
              codigo: 'CACAMBA_LIBERADA',
              mensagem: 'A divergência caiu para 1,85%, dentro da tolerância de 4,00%: a caçamba R010 foi liberada.',
            },
          ],
        },
      });
    });

    it('aceita corrigir o número e o peso ao mesmo tempo', () => {
      const r = resultado(entrada({ correcao: { numeroNf: 'NF-1002', pesoNfKg: 10800 } }));
      expect(r).toMatchObject({ numeroNf: 'NF-1002', pesoNfKg: 10800, bloqueada: false });
    });

    it('a justificativa não é exigida', () => {
      expect(resultado(entrada({ justificativa: null })).bloqueada).toBe(false);
      expect(resultado(entrada({ justificativa: '   ' })).bloqueada).toBe(false);
    });

    it('usa a pesagem do retorno, não um valor fixo', () => {
      // líquido de 9.000 kg contra a NF corrigida de 9.100 kg: 1,10%
      const r = resultado(
        entrada({
          origem: { pesoBrutoKg: 11500, taraKg: 2500 },
          correcao: { pesoNfKg: 9100 },
        }),
      );
      expect(r).toMatchObject({ pesoLiquidoKg: 9000, divergenciaPercentual: 1.1 });
    });

    it('NF maior que o peso pesado também conta como divergência', () => {
      // NF de 11.300 kg contra 11.000 kg pesados: 300 ÷ 11.300 = 2,65%
      expect(resultado(entrada({ correcao: { pesoNfKg: 11300 } })).divergenciaPercentual).toBe(2.65);
    });

    it('4,00% exatos ainda estão dentro da tolerância', () => {
      const r = resultado(
        entrada({
          origem: { pesoBrutoKg: 12400, taraKg: 2000, pesoNfKg: 9000 }, // líquido 10.400
          correcao: { pesoNfKg: 10000 },
        }),
      );
      expect(r).toMatchObject({ divergenciaPercentual: 4, bloqueada: false });
    });

    it('usa a tolerância recebida: 5% de divergência passa com tolerância de 10%', () => {
      const r = resultado(entrada({ correcao: { pesoNfKg: 10476.19 }, toleranciaPercent: 10 }));
      expect(r.divergenciaPercentual).toBe(5);
      expect(r).toMatchObject({ bloqueada: false });
      expect(r.avisos[0].mensagem).toContain('dentro da tolerância de 10,00%');
    });
  });

  describe('quando a divergência continua acima da tolerância', () => {
    it('exige justificativa e não corrige sem ela', () => {
      const v = avaliarCorrecaoNf(entrada({ correcao: { pesoNfKg: 10500 } })).violacao;
      expect(v).toEqual({
        codigo: 'JUSTIFICATIVA_OBRIGATORIA',
        tipo: 'REGRA',
        mensagem: 'A divergência continua em 4,76%, acima da tolerância de 4,00%: informe a justificativa.',
      });
    });

    it.each([null, '', '   ', ' \t\n '])('justificativa %j não vale', (justificativa) => {
      expect(violacao(entrada({ correcao: { pesoNfKg: 10500 }, justificativa }))?.codigo).toBe(
        'JUSTIFICATIVA_OBRIGATORIA',
      );
    });

    it('com justificativa, a correção é aceita e a caçamba continua bloqueada', () => {
      expect(avaliarCorrecaoNf(entrada({ correcao: { pesoNfKg: 10500 }, justificativa: 'NF reemitida' }))).toEqual({
        resultado: {
          numeroNf: 'NF-1001',
          pesoNfKg: 10500,
          pesoLiquidoKg: 11000,
          divergenciaPercentual: 4.76,
          bloqueada: true,
          avisos: [
            {
              codigo: 'CACAMBA_CONTINUA_BLOQUEADA',
              mensagem:
                'A divergência é de 4,76%, ainda acima da tolerância de 4,00%: a caçamba R010 continua bloqueada.',
            },
          ],
        },
      });
    });

    it('4,01% já passa da tolerância', () => {
      const e = entrada({
        origem: { pesoBrutoKg: 12401, taraKg: 2000, pesoNfKg: 9000 }, // líquido 10.401
        correcao: { pesoNfKg: 10000 },
      });
      expect(violacao(e)?.codigo).toBe('JUSTIFICATIVA_OBRIGATORIA');
      expect(resultado({ ...e, justificativa: 'ok' })).toMatchObject({ divergenciaPercentual: 4.01, bloqueada: true });
    });

    it('corrigir só o número não muda a divergência: continua bloqueada, com justificativa', () => {
      const e = entrada({ correcao: { numeroNf: 'NF-1002', pesoNfKg: null } });
      expect(violacao(e)?.codigo).toBe('JUSTIFICATIVA_OBRIGATORIA');

      const r = resultado({ ...e, justificativa: 'Número digitado errado' });
      expect(r).toMatchObject({
        numeroNf: 'NF-1002',
        pesoNfKg: 10000, // o peso continua o da NF atual
        divergenciaPercentual: 10,
        bloqueada: true,
      });
      expect(r.avisos.map((a) => a.codigo)).toEqual(['CACAMBA_CONTINUA_BLOQUEADA']);
    });

    it('parte da NF vigente: depois de uma correção, a seguinte compara com a última', () => {
      // a NF vigente já é a corrigida (10.500 kg, 4,76%); agora vai para 10.600 kg (3,77%)
      const r = resultado(
        entrada({
          origem: { numeroNf: 'NF-1002', pesoNfKg: 10500 },
          correcao: { pesoNfKg: 10600 },
        }),
      );
      expect(r).toMatchObject({ numeroNf: 'NF-1002', pesoNfKg: 10600, divergenciaPercentual: 3.77, bloqueada: false });
    });
  });

  describe('quando a caçamba não tem NF a corrigir', () => {
    it.each([
      ['VAZIA', 'vazia'],
      ['EM_ENCHIMENTO', 'em enchimento'],
      ['CHEIA_P_VENDA', 'cheia para venda'],
      ['COLETADA', 'coletada'],
    ] as const)('caçamba %s sem bloqueio → estado, informando a situação', (statusCarga, rotulo) => {
      expect(avaliarCorrecaoNf(entrada({ cacamba: { statusCarga, bloqueada: false } })).violacao).toEqual({
        codigo: 'CACAMBA_NAO_ESTA_BLOQUEADA',
        tipo: 'ESTADO',
        mensagem: `A caçamba R010 não está bloqueada (situação atual: ${rotulo}): só a caçamba bloqueada por divergência de peso tem NF a corrigir.`,
      });
    });

    it('a falta de bloqueio é a primeira verificação, antes de olhar o retorno', () => {
      expect(violacao(entrada({ cacamba: { bloqueada: false }, origem: null }))?.codigo).toBe(
        'CACAMBA_NAO_ESTA_BLOQUEADA',
      );
    });

    it('bloqueada, mas sem retorno registrado → estado', () => {
      expect(avaliarCorrecaoNf(entrada({ origem: null })).violacao).toEqual({
        codigo: 'CACAMBA_BLOQUEADA_SEM_RETORNO',
        tipo: 'ESTADO',
        mensagem:
          'A caçamba R010 está bloqueada, mas não há retorno registrado com a NF da subcontratada: não há o que corrigir.',
      });
    });
  });

  describe('quando a correção não muda nada', () => {
    it('nem o número nem o peso informados → regra, mostrando a NF atual', () => {
      expect(avaliarCorrecaoNf(entrada({ correcao: { numeroNf: null, pesoNfKg: null } })).violacao).toEqual({
        codigo: 'CORRECAO_SEM_ALTERACAO',
        tipo: 'REGRA',
        mensagem: 'Nada a corrigir: informe um número ou um peso de NF diferente do atual (NF-1001, 10.000,00 kg).',
      });
    });

    it.each([
      ['o mesmo número', { numeroNf: 'NF-1001', pesoNfKg: null }],
      ['o mesmo peso', { numeroNf: null, pesoNfKg: 10000 }],
      ['os dois iguais', { numeroNf: 'NF-1001', pesoNfKg: 10000 }],
    ])('informar %s → regra', (_nome, correcao) => {
      expect(violacao(entrada({ correcao }))?.codigo).toBe('CORRECAO_SEM_ALTERACAO');
    });

    it('compara o peso em centésimos, sem erro de ponto flutuante', () => {
      // 0,1 + 0,2 é 0,30000000000000004; como peso da NF deve valer o mesmo que 0,3
      expect(violacao(entrada({ origem: { pesoNfKg: 0.3 }, correcao: { pesoNfKg: 0.1 + 0.2 } }))?.codigo).toBe(
        'CORRECAO_SEM_ALTERACAO',
      );
    });

    it('número diferente só no tamanho da letra já é uma correção', () => {
      expect(
        avaliarCorrecaoNf(entrada({ correcao: { numeroNf: 'nf-1001', pesoNfKg: 10800 } })).resultado,
      ).toBeDefined();
      expect(
        violacao(entrada({ correcao: { numeroNf: 'nf-1001', pesoNfKg: null }, justificativa: 'x' })),
      ).toBeUndefined();
    });

    it('mudar só um dos dois basta', () => {
      expect(violacao(entrada({ correcao: { numeroNf: 'NF-1001', pesoNfKg: 10800 } }))).toBeUndefined();
      expect(
        violacao(entrada({ correcao: { numeroNf: 'NF-1002', pesoNfKg: 10000 }, justificativa: 'x' })),
      ).toBeUndefined();
    });
  });

  describe('o peso da NF', () => {
    it.each([0, -5, NaN, 0.004])('peso %s → regra', (pesoNfKg) => {
      expect(avaliarCorrecaoNf(entrada({ correcao: { pesoNfKg } })).violacao).toEqual({
        codigo: 'PESO_NF_INVALIDO',
        tipo: 'REGRA',
        mensagem: 'O peso líquido da NF precisa ser maior que zero.',
      });
    });

    it.each([4, null])('recusa divergência que não cabe no banco (tolerância %s)', (toleranciaPercent) => {
      const e = entrada({ correcao: { pesoNfKg: 0.01 }, justificativa: 'x', toleranciaPercent });
      expect(violacao(e)).toMatchObject({ codigo: 'DIVERGENCIA_FORA_DO_LIMITE', tipo: 'REGRA' });
    });

    it('o menor peso válido é 0,01 kg', () => {
      expect(
        violacao(entrada({ origem: { pesoBrutoKg: 3430 }, correcao: { pesoNfKg: 0.01 }, justificativa: 'x' })),
      ).toBeUndefined();
    });
  });

  describe('a data', () => {
    it('no futuro → regra, com 5 minutos de tolerância para o relógio do aparelho', () => {
      const limite = new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS);
      expect(violacao(entrada({ dataHora: limite }))).toBeUndefined();
      expect(avaliarCorrecaoNf(entrada({ dataHora: new Date(limite.getTime() + 1) })).violacao).toEqual({
        codigo: 'DATA_NO_FUTURO',
        tipo: 'REGRA',
        mensagem: 'A data e a hora da correção não podem estar no futuro.',
      });
    });

    it('anterior à última movimentação da caçamba → regra; igual a ela, pode', () => {
      const ultima = new Date('2026-11-02T12:00:00.000Z');
      expect(violacao(entrada({ dataHora: ultima, dataUltimaMovimentacao: ultima }))).toBeUndefined();

      const v = avaliarCorrecaoNf(
        entrada({
          dataHora: new Date(ultima.getTime() - 1),
          dataUltimaMovimentacao: ultima,
        }),
      ).violacao;
      expect(v).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('caçamba R010');
      expect(v?.mensagem).toContain('02/11/2026');
    });

    it('sem movimentação anterior, qualquer data passada vale', () => {
      expect(
        violacao(entrada({ dataHora: new Date('2020-01-01T00:00:00Z'), dataUltimaMovimentacao: null })),
      ).toBeUndefined();
    });
  });

  describe('a ordem das verificações', () => {
    const tudoErrado = () =>
      entrada({
        cacamba: { bloqueada: false },
        origem: { numeroNf: 'NF-1001', pesoNfKg: 10000 },
        correcao: { numeroNf: null, pesoNfKg: 10000 }, // sem alteração
        dataHora: new Date(AGORA.getTime() + 24 * 3600 * 1000),
      });

    it('o bloqueio vem antes de tudo', () => {
      expect(violacao(tudoErrado())?.codigo).toBe('CACAMBA_NAO_ESTA_BLOQUEADA');
    });

    it('depois do bloqueio, o retorno de origem', () => {
      expect(
        violacao({ ...tudoErrado(), cacamba: { ...tudoErrado().cacamba, bloqueada: true }, origem: null })?.codigo,
      ).toBe('CACAMBA_BLOQUEADA_SEM_RETORNO');
    });

    it('depois, a correção sem alteração', () => {
      const e = { ...tudoErrado(), cacamba: { ...tudoErrado().cacamba, bloqueada: true } };
      expect(violacao(e)?.codigo).toBe('CORRECAO_SEM_ALTERACAO');
    });

    it('depois, o peso da NF, antes da data', () => {
      const e = {
        ...tudoErrado(),
        cacamba: { ...tudoErrado().cacamba, bloqueada: true },
        correcao: { numeroNf: null, pesoNfKg: 0 },
      };
      expect(violacao(e)?.codigo).toBe('PESO_NF_INVALIDO');
    });

    it('depois, a data, antes da justificativa', () => {
      const e = {
        ...tudoErrado(),
        cacamba: { ...tudoErrado().cacamba, bloqueada: true },
        correcao: { numeroNf: null, pesoNfKg: 10500 }, // ainda acima da tolerância, sem justificativa
      };
      expect(violacao(e)?.codigo).toBe('DATA_NO_FUTURO');
    });

    it('por último, a justificativa', () => {
      expect(violacao(entrada({ correcao: { pesoNfKg: 10500 } }))?.codigo).toBe('JUSTIFICATIVA_OBRIGATORIA');
    });
  });

  it('com a comparação de peso desligada, a correção libera sem exigir justificativa', () => {
    const r = resultado(entrada({ correcao: { pesoNfKg: 10500 }, toleranciaPercent: null }));
    expect(r.bloqueada).toBe(false);
    expect(r.avisos).toEqual([
      { codigo: 'CACAMBA_LIBERADA', mensagem: expect.stringContaining('comparação de peso está desligada') },
    ]);
  });

  it('é uma função pura: não altera a entrada', () => {
    const e = entrada({ correcao: { pesoNfKg: 10500 }, justificativa: 'ok' });
    const copia = structuredClone(e);
    avaliarCorrecaoNf(e);
    expect(e).toEqual(copia);
  });
});
