import { describe, expect, it } from 'vitest';
import {
  avaliarRetornoCheia,
  calcularPesagem,
  type EntradaRetornoCheia,
  type LocalDoRetorno,
} from './retorno-cheia.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';

const AGORA = new Date('2026-11-02T14:00:00.000Z');

const PATIO_CHEIAS: LocalDoRetorno = { id: 3, nome: 'Pátio Cheias', ativo: true, funcao: 'CHEIAS_VENDA' };
const PATIO_MISTO: LocalDoRetorno = { id: 4, nome: 'Pátio Misto', ativo: true, funcao: 'MISTO' };

/**
 * Um retorno válido: líquido de 10.000 kg contra 10.000 kg na NF (divergência zero).
 * Cada teste muda só o que quer provar.
 */
function entrada(
  mudancas: {
    cacamba?: Partial<EntradaRetornoCheia['cacamba']>;
    material?: Partial<NonNullable<EntradaRetornoCheia['material']>> | null;
    compradora?: Partial<NonNullable<EntradaRetornoCheia['material']>['compradora']>;
    pesagem?: Partial<EntradaRetornoCheia['pesagem']>;
    justificativa?: string | null;
    local?: Partial<EntradaRetornoCheia['local']>;
    toleranciaPercent?: number | null;
    dataHora?: Date;
    dataUltimaMovimentacao?: Date | null;
  } = {},
): EntradaRetornoCheia {
  return {
    cacamba: {
      numero: 'R010',
      tipoRecipiente: 'ROLL_ON_ECOLOGICA',
      statusCarga: 'EM_ENCHIMENTO',
      proprietarioId: 1,
      subcontratadaAtual: { nome: 'Subcontratada 1' },
      materialAtual: { id: 10, nome: 'Material 1' },
      ...mudancas.cacamba,
    },
    material:
      mudancas.material === null
        ? null
        : {
            id: 10,
            nome: 'Material 1',
            ativo: true,
            permitePoli: true,
            ...mudancas.material,
            compradora: { nome: 'Compradora A', ativo: true, transportadoraId: 1, ...mudancas.compradora },
          },
    pesagem: { pesoBrutoKg: 12430, taraKg: 2430, pesoNfKg: 10000, ...mudancas.pesagem },
    justificativa: mudancas.justificativa ?? null,
    local: { informado: PATIO_CHEIAS, mistosAtivos: [PATIO_MISTO], ...mudancas.local },
    toleranciaPercent: mudancas.toleranciaPercent === undefined ? 4 : mudancas.toleranciaPercent,
    agora: AGORA,
    dataHora: mudancas.dataHora ?? AGORA,
    dataUltimaMovimentacao: mudancas.dataUltimaMovimentacao ?? null,
  };
}

/** Os testes de recusa só olham a violação; os de sucesso, o resultado. */
const violacao = (e: EntradaRetornoCheia) => avaliarRetornoCheia(e).violacao;
const resultado = (e: EntradaRetornoCheia) => {
  const r = avaliarRetornoCheia(e);
  if (!r.resultado) throw new Error(`Deveria ter sido aceito, mas veio: ${r.violacao?.codigo}`);
  return r.resultado;
};

describe('calcularPesagem', () => {
  const calcular = (liquidoKg: number, nfKg: number, toleranciaPercent = 4) =>
    calcularPesagem({ pesoBrutoKg: liquidoKg + 2430, taraKg: 2430, pesoNfKg: nfKg, toleranciaPercent });

  it('calcula o líquido sem erro de ponto flutuante', () => {
    // 12430.3 - 2430.1 dá 10000.200000000001 em ponto flutuante
    const r = calcularPesagem({ pesoBrutoKg: 12430.3, taraKg: 2430.1, pesoNfKg: 10000.2, toleranciaPercent: 4 });
    expect(r.pesoLiquidoKg).toBe(10000.2);
    expect(r.divergenciaPercentual).toBe(0);
  });

  it('converte pesos com casas decimais sem perder um centésimo', () => {
    // 8,2 × 100 dá 819,9999999999999 em ponto flutuante; cortar em vez de arredondar perderia 1 centésimo
    const r = calcularPesagem({ pesoBrutoKg: 8.2, taraKg: 0.57, pesoNfKg: 7.63, toleranciaPercent: 4 });
    expect(r.pesoLiquidoKg).toBe(7.63);
    expect(r.divergenciaPercentual).toBe(0);
  });

  it('divergência zero quando o líquido é igual ao da NF', () => {
    expect(calcular(10000, 10000)).toEqual({ pesoLiquidoKg: 10000, divergenciaPercentual: 0, excedeTolerancia: false });
  });

  it('divergência = |líquido − NF| ÷ NF × 100', () => {
    expect(calcular(10250, 10000).divergenciaPercentual).toBe(2.5);
    expect(calcular(9750, 10000).divergenciaPercentual).toBe(2.5);
    expect(calcular(3000, 2000).divergenciaPercentual).toBe(50);
  });

  it('a divergência para mais e para menos é a mesma', () => {
    expect(calcular(10321, 10000).divergenciaPercentual).toBe(calcular(9679, 10000).divergenciaPercentual);
  });

  it('pode passar de 100%', () => {
    expect(calcular(5000, 1000).divergenciaPercentual).toBe(400);
  });

  it('arredonda para 2 casas, e a metade sobe', () => {
    // 1 centésimo de kg sobre 40 kg = 0,025%
    expect(calcular(40.01, 40).divergenciaPercentual).toBe(0.03);
    // 1 centésimo de kg sobre 30 kg = 0,0333…%
    expect(calcular(30.01, 30).divergenciaPercentual).toBe(0.03);
    // 1 centésimo de kg sobre 60 kg = 0,01666…%
    expect(calcular(60.01, 60).divergenciaPercentual).toBe(0.02);
  });

  describe('tolerância', () => {
    it('exatamente na tolerância ainda está dentro (só "passar" bloqueia)', () => {
      expect(calcular(10400, 10000)).toMatchObject({ divergenciaPercentual: 4, excedeTolerancia: false });
      expect(calcular(9600, 10000)).toMatchObject({ divergenciaPercentual: 4, excedeTolerancia: false });
    });

    it('um centésimo de ponto percentual acima já bloqueia', () => {
      expect(calcular(10401, 10000)).toMatchObject({ divergenciaPercentual: 4.01, excedeTolerancia: true });
      expect(calcular(9599, 10000)).toMatchObject({ divergenciaPercentual: 4.01, excedeTolerancia: true });
    });

    it('decide pelo valor arredondado, o mesmo que fica gravado e aparece na tela', () => {
      // 4,004% arredonda para 4,00%: não pode aparecer "4,00%" e a caçamba ficar bloqueada
      expect(calcular(10400.4, 10000)).toMatchObject({ divergenciaPercentual: 4, excedeTolerancia: false });
    });

    it('aceita tolerância com casas decimais', () => {
      expect(calcular(10250, 10000, 2.5).excedeTolerancia).toBe(false);
      expect(calcular(10251, 10000, 2.5).excedeTolerancia).toBe(true);
      // 4,35 × 100 dá 434,99999999999994 em ponto flutuante: 4,35% exatos não podem bloquear
      expect(calcular(10435, 10000, 4.35)).toMatchObject({ divergenciaPercentual: 4.35, excedeTolerancia: false });
      expect(calcular(10436, 10000, 4.35).excedeTolerancia).toBe(true);
    });

    it('tolerância zero bloqueia qualquer diferença que apareça nas 2 casas', () => {
      expect(calcular(10000, 10000, 0).excedeTolerancia).toBe(false);
      expect(calcular(10001, 10000, 0).excedeTolerancia).toBe(true);
    });

    it('usa a tolerância recebida, não um valor fixo', () => {
      expect(calcular(10500, 10000, 4).excedeTolerancia).toBe(true);
      expect(calcular(10500, 10000, 5).excedeTolerancia).toBe(false);
    });
  });

  it('não calcula com NF zerada (dividiria por zero)', () => {
    expect(() => calcular(10000, 0)).toThrow(/maior que zero/);
  });
});

describe('avaliarRetornoCheia', () => {
  it('aceita o retorno dentro da tolerância e devolve o que gravar', () => {
    expect(avaliarRetornoCheia(entrada({ pesagem: { pesoBrutoKg: 12680, taraKg: 2430, pesoNfKg: 10000 } }))).toEqual({
      resultado: {
        pesoLiquidoKg: 10250,
        divergenciaPercentual: 2.5,
        bloqueada: false,
        materialId: 10,
        localDestinoId: PATIO_CHEIAS.id,
        avisos: [],
      },
    });
  });

  describe('a caçamba precisa estar voltando de uma subcontratada', () => {
    it.each([
      ['VAZIA', 'vazia'],
      ['CHEIA_P_VENDA', 'cheia para venda'],
      ['COLETADA', 'coletada'],
    ] as const)('recusa caçamba %s no pátio, citando a situação (estado, 409)', (statusCarga, rotulo) => {
      const v = violacao(entrada({ cacamba: { statusCarga, subcontratadaAtual: null } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain(rotulo);
    });

    it('recusa caçamba em enchimento no pátio (ex.: fixa na baia)', () => {
      const v = violacao(entrada({ cacamba: { statusCarga: 'EM_ENCHIMENTO', subcontratadaAtual: null } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA', tipo: 'ESTADO' });
    });

    it.each([
      ['VAZIA', 'vazia'],
      ['CHEIA_P_VENDA', 'cheia para venda'],
      ['COLETADA', 'coletada'],
    ] as const)('recusa caçamba na subcontratada que consta como %s (dado inconsistente)', (statusCarga, rotulo) => {
      const v = violacao(entrada({ cacamba: { statusCarga, subcontratadaAtual: { nome: 'Subcontratada 2' } } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_EM_ENCHIMENTO', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain('Subcontratada 2');
      expect(v?.mensagem).toContain(rotulo);
    });
  });

  describe('o material', () => {
    it('é obrigatório quando a caçamba não tem material e nenhum foi informado (regra, 422)', () => {
      const v = violacao(entrada({ cacamba: { materialAtual: null }, material: null }));
      expect(v).toMatchObject({ codigo: 'MATERIAL_OBRIGATORIO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('R010');
    });

    it('caçamba sem material aceita o retorno quando o material é informado, sem aviso', () => {
      const r = resultado(entrada({ cacamba: { materialAtual: null }, material: { id: 11, nome: 'Material 2' } }));
      expect(r.materialId).toBe(11);
      expect(r.avisos).toEqual([]);
    });

    it('o mesmo material da saída segue sem aviso', () => {
      expect(resultado(entrada()).avisos).toEqual([]);
    });

    it('material diferente do da saída é aceito com aviso que cita os dois', () => {
      const r = resultado(entrada({ material: { id: 11, nome: 'Material 1 Contaminado' } }));
      expect(r.materialId).toBe(11);
      expect(r.avisos).toEqual([
        {
          codigo: 'MATERIAL_DIFERENTE_DA_SAIDA',
          mensagem: 'A caçamba saiu com Material 1 e voltou com Material 1 Contaminado.',
        },
      ]);
    });

    describe('o material novo é conferido como na saída', () => {
      const novo = { id: 11, nome: 'Material 2' };

      it('recusa material inativo', () => {
        expect(violacao(entrada({ material: { ...novo, ativo: false } }))).toMatchObject({
          codigo: 'MATERIAL_INATIVO',
          tipo: 'REGRA',
        });
      });

      it('recusa material de compradora inativa', () => {
        expect(violacao(entrada({ material: novo, compradora: { ativo: false } }))).toMatchObject({
          codigo: 'COMPRADORA_INATIVA',
          tipo: 'REGRA',
        });
      });

      it('recusa material de compradora que não atende o proprietário', () => {
        expect(violacao(entrada({ material: novo, compradora: { transportadoraId: 2 } }))).toMatchObject({
          codigo: 'MATERIAL_DE_OUTRO_PROPRIETARIO',
          tipo: 'REGRA',
        });
      });

      it('recusa material só de roll-on em caçamba poli', () => {
        expect(
          violacao(
            entrada({
              cacamba: { tipoRecipiente: 'POLI_ECOLOGICA' },
              material: { ...novo, permitePoli: false },
            }),
          ),
        ).toMatchObject({ codigo: 'MATERIAL_SO_ROLL_ON', tipo: 'REGRA' });
      });

      it('aceita material só de roll-on em caçamba roll-on', () => {
        expect(violacao(entrada({ material: { ...novo, permitePoli: false } }))).toBeUndefined();
      });

      it('caçamba sem material também passa pela conferência', () => {
        expect(
          violacao(entrada({ cacamba: { materialAtual: null }, material: { ...novo, ativo: false } })),
        ).toMatchObject({ codigo: 'MATERIAL_INATIVO' });
      });
    });

    describe('o material da saída não trava o retorno', () => {
      it.each([
        ['inativo', { ativo: false }, {}],
        ['de compradora inativa', {}, { ativo: false }],
        ['de compradora de outro proprietário', {}, { transportadoraId: 2 }],
      ])('aceita o retorno mesmo com o material %s hoje', (_nome, material, compradora) => {
        expect(violacao(entrada({ material, compradora }))).toBeUndefined();
      });

      it('aceita material só de roll-on que já estava em caçamba poli', () => {
        expect(
          violacao(
            entrada({
              cacamba: { tipoRecipiente: 'POLI_CONVENCIONAL' },
              material: { permitePoli: false },
            }),
          ),
        ).toBeUndefined();
      });
    });
  });

  describe('a pesagem', () => {
    it.each([
      ['zero', 0],
      ['negativo', -5],
    ])('recusa peso da NF %s', (_nome, pesoNfKg) => {
      expect(violacao(entrada({ pesagem: { pesoNfKg } }))).toMatchObject({ codigo: 'PESO_NF_INVALIDO', tipo: 'REGRA' });
    });

    it('aceita a maior divergência que cabe no banco e recusa a seguinte pedindo para conferir o peso', () => {
      const com = (pesoBrutoKg: number) =>
        entrada({ pesagem: { pesoBrutoKg, taraKg: 1, pesoNfKg: 0.01 }, justificativa: 'x' });
      expect(resultado(com(10_001)).divergenciaPercentual).toBe(99_999_900);
      expect(violacao(com(10_001.02))).toEqual({
        codigo: 'DIVERGENCIA_FORA_DO_LIMITE',
        tipo: 'REGRA',
        mensagem:
          'O peso da NF (0,01 kg) está muito distante do peso pesado (10.000,02 kg): confira o peso da NF e o peso bruto.',
      });
    });

    it.each([
      ['igual à tara', 2430],
      ['menor que a tara', 2000],
    ])('recusa peso bruto %s e cita os valores', (_nome, pesoBrutoKg) => {
      const v = violacao(entrada({ pesagem: { pesoBrutoKg, taraKg: 2430 } }));
      expect(v).toMatchObject({ codigo: 'PESO_LIQUIDO_INVALIDO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('2.430,00');
    });

    it('aceita líquido de apenas um centésimo de kg', () => {
      expect(
        violacao(
          entrada({
            pesagem: { pesoBrutoKg: 2430.01, taraKg: 2430, pesoNfKg: 0.01 },
          }),
        ),
      ).toBeUndefined();
    });
  });

  describe('a data', () => {
    it('recusa data no futuro', () => {
      const dataHora = new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS + 1);
      expect(violacao(entrada({ dataHora }))).toMatchObject({ codigo: 'DATA_NO_FUTURO', tipo: 'REGRA' });
    });

    it('aceita até 5 minutos à frente (relógio do aparelho)', () => {
      const dataHora = new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS);
      expect(violacao(entrada({ dataHora }))).toBeUndefined();
    });

    it('recusa retorno anterior à última movimentação e cita quando foi', () => {
      const v = violacao(
        entrada({
          dataHora: new Date('2026-11-01T10:00:00.000Z'),
          dataUltimaMovimentacao: new Date('2026-11-01T10:00:01.000Z'),
        }),
      );
      expect(v).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('01/11/2026');
    });

    it('aceita retorno no mesmo instante da última movimentação', () => {
      const instante = new Date('2026-11-01T10:00:00.000Z');
      expect(violacao(entrada({ dataHora: instante, dataUltimaMovimentacao: instante }))).toBeUndefined();
    });
  });

  describe('a divergência', () => {
    const acima = { pesagem: { pesoBrutoKg: 13000, taraKg: 2430, pesoNfKg: 10000 } }; // líquido 10.570 → 5,70%

    it('dentro da tolerância não exige justificativa nem bloqueia', () => {
      const r = resultado(entrada({ pesagem: { pesoBrutoKg: 12830, taraKg: 2430, pesoNfKg: 10000 } })); // 4,00%
      expect(r).toMatchObject({ divergenciaPercentual: 4, bloqueada: false });
      expect(r.avisos).toEqual([]);
    });

    it('acima da tolerância exige justificativa, citando a divergência e a tolerância (regra, 422)', () => {
      const v = violacao(entrada(acima));
      expect(v).toMatchObject({ codigo: 'JUSTIFICATIVA_OBRIGATORIA', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('5,70%');
      expect(v?.mensagem).toContain('4,00%');
    });

    it.each([
      ['vazia', ''],
      ['só espaços', '   '],
      ['nula', null],
    ])('justificativa %s não vale', (_nome, justificativa) => {
      expect(violacao(entrada({ ...acima, justificativa }))).toMatchObject({ codigo: 'JUSTIFICATIVA_OBRIGATORIA' });
    });

    it('com justificativa, aceita e bloqueia a caçamba, avisando', () => {
      const r = resultado(entrada({ ...acima, justificativa: 'NF da subcontratada com peso errado' }));
      expect(r).toMatchObject({ divergenciaPercentual: 5.7, bloqueada: true });
      expect(r.avisos).toEqual([
        {
          codigo: 'CACAMBA_BLOQUEADA',
          mensagem:
            'A divergência de 5,70% passou da tolerância de 4,00%: a caçamba R010 ficou bloqueada até a correção da NF.',
        },
      ]);
    });

    it('divergência para menos (líquido menor que a NF) também bloqueia', () => {
      const r = resultado(
        entrada({
          pesagem: { pesoBrutoKg: 11930, taraKg: 2430, pesoNfKg: 10000 }, // líquido 9.500 → 5,00%
          justificativa: 'Perdeu carga no caminho',
        }),
      );
      expect(r).toMatchObject({ divergenciaPercentual: 5, bloqueada: true });
    });

    it('justificativa informada sem necessidade é aceita e não bloqueia', () => {
      const r = resultado(entrada({ justificativa: 'Conferido' }));
      expect(r.bloqueada).toBe(false);
    });

    it('usa a tolerância recebida', () => {
      expect(resultado(entrada({ ...acima, toleranciaPercent: 6 })).bloqueada).toBe(false);
      expect(resultado(entrada({ ...acima, justificativa: null, toleranciaPercent: null })).bloqueada).toBe(false);
    });

    it('material diferente e divergência juntos geram os dois avisos', () => {
      const r = resultado(
        entrada({
          ...acima,
          justificativa: 'x',
          material: { id: 11, nome: 'Material 2' },
        }),
      );
      expect(r.avisos.map((a) => a.codigo)).toEqual(['MATERIAL_DIFERENTE_DA_SAIDA', 'CACAMBA_BLOQUEADA']);
    });
  });

  describe('o local de destino', () => {
    const acima = { pesagem: { pesoBrutoKg: 13000, taraKg: 2430, pesoNfKg: 10000 }, justificativa: 'NF errada' };

    it.each([
      ['de cheias', PATIO_CHEIAS],
      ['misto', PATIO_MISTO],
    ])('aceita local %s informado', (_nome, informado) => {
      expect(resultado(entrada({ local: { informado } })).localDestinoId).toBe(informado.id);
    });

    it('recusa local informado inativo', () => {
      expect(violacao(entrada({ local: { informado: { ...PATIO_CHEIAS, ativo: false } } }))).toMatchObject({
        codigo: 'LOCAL_INATIVO',
        tipo: 'REGRA',
      });
    });

    it.each([
      ['VAZIAS_GIRO', 'de vazias'],
      ['FIXAS', 'de fixas'],
      ['FORA_OPERACAO', 'fora de operação'],
    ] as const)('recusa local %s, que não recebe caçamba cheia', (funcao, rotulo) => {
      const v = violacao(entrada({ local: { informado: { id: 9, nome: 'Local X', ativo: true, funcao } } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_NAO_RECEBE_CHEIA', tipo: 'REGRA' });
      expect(v?.mensagem).toContain(rotulo);
    });

    it('dentro da tolerância o local é sempre obrigatório, mesmo havendo um único misto', () => {
      const v = violacao(entrada({ local: { informado: null, mistosAtivos: [PATIO_MISTO] } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_DESTINO_OBRIGATORIO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('R010');
    });

    it('caçamba bloqueada, sem local informado, vai para o único local misto ativo', () => {
      const r = resultado(entrada({ ...acima, local: { informado: null, mistosAtivos: [PATIO_MISTO] } }));
      expect(r).toMatchObject({ bloqueada: true, localDestinoId: PATIO_MISTO.id });
    });

    it('caçamba bloqueada pode ir para outro local, se informado', () => {
      const r = resultado(entrada({ ...acima, local: { informado: PATIO_CHEIAS, mistosAtivos: [PATIO_MISTO] } }));
      expect(r.localDestinoId).toBe(PATIO_CHEIAS.id);
    });

    it.each([
      ['nenhum local misto', []],
      ['mais de um local misto', [PATIO_MISTO, { ...PATIO_MISTO, id: 5, nome: 'Misto 2' }]],
      ['um local misto, mas inativo', [{ ...PATIO_MISTO, ativo: false }]],
      ['uma lista em que o único "misto" não é misto', [PATIO_CHEIAS]],
    ])('caçamba bloqueada, sem local informado e com %s, exige o local', (_nome, mistosAtivos) => {
      const v = violacao(entrada({ ...acima, local: { informado: null, mistosAtivos } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_DESTINO_OBRIGATORIO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('tolerância');
    });
  });

  describe('quando há mais de um problema, vale a ordem das regras', () => {
    const ruinsTodos = {
      cacamba: { subcontratadaAtual: null },
      material: null,
      pesagem: { pesoBrutoKg: 100, taraKg: 2430, pesoNfKg: 0 },
      dataHora: new Date(AGORA.getTime() + 60 * 60 * 1000),
      local: { informado: { ...PATIO_CHEIAS, ativo: false } },
    };

    it('situação da caçamba vem antes de tudo', () => {
      expect(violacao(entrada(ruinsTodos))?.codigo).toBe('CACAMBA_NAO_ESTA_NA_SUBCONTRATADA');
    });

    it('depois, o material', () => {
      const { cacamba: _, ...resto } = ruinsTodos;
      expect(violacao(entrada(resto))?.codigo).toBe('MATERIAL_OBRIGATORIO');
    });

    it('depois, a pesagem (NF antes do líquido)', () => {
      const { cacamba: _, material: __, ...resto } = ruinsTodos;
      expect(violacao(entrada({ ...resto, material: undefined }))?.codigo).toBe('PESO_NF_INVALIDO');
      expect(
        violacao(
          entrada({
            ...resto,
            material: undefined,
            pesagem: { pesoBrutoKg: 100, taraKg: 2430, pesoNfKg: 10000 },
          }),
        )?.codigo,
      ).toBe('PESO_LIQUIDO_INVALIDO');
    });

    it('depois, a data', () => {
      const { cacamba: _, material: __, pesagem: ___, ...resto } = ruinsTodos;
      expect(violacao(entrada(resto))?.codigo).toBe('DATA_NO_FUTURO');
    });

    it('depois, a justificativa; por último, o local', () => {
      const semData = {
        pesagem: { pesoBrutoKg: 13000, taraKg: 2430, pesoNfKg: 10000 },
        local: ruinsTodos.local,
      };
      expect(violacao(entrada(semData))?.codigo).toBe('JUSTIFICATIVA_OBRIGATORIA');
      expect(violacao(entrada({ ...semData, justificativa: 'ok' }))?.codigo).toBe('LOCAL_INATIVO');
    });
  });
});
