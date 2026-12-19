import { describe, expect, it } from 'vitest';
import type { LocalDoRetorno } from './retorno-cheia.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';
import { avaliarVendaColeta, type EntradaVendaColeta } from './venda-coleta.regras';

const AGORA = new Date('2026-11-02T14:00:00.000Z');

const FORA: LocalDoRetorno = { id: 7, nome: 'Fora de Operação', ativo: true, funcao: 'FORA_OPERACAO' };

function entrada(
  mudancas: {
    cacamba?: Partial<EntradaVendaColeta['cacamba']>;
    material?: Partial<Omit<EntradaVendaColeta['material'], 'compradora'>>;
    compradora?: Partial<EntradaVendaColeta['material']['compradora']>;
    materialNaColeta?: EntradaVendaColeta['materialNaColeta'];
    pesagem?: Partial<EntradaVendaColeta['pesagem']>;
    numeroNf?: string | null;
    local?: Partial<EntradaVendaColeta['local']>;
    dataHora?: Date;
    dataUltimaMovimentacao?: Date | null;
  } = {},
): EntradaVendaColeta {
  return {
    cacamba: {
      numero: 'R010',
      tipoRecipiente: 'ROLL_ON_ECOLOGICA',
      perfilUso: 'GIRO_SUBCONTRATADA',
      statusCarga: 'CHEIA_P_VENDA',
      bloqueada: false,
      proprietarioId: 1,
      subcontratadaAtual: null,
      materialAtual: { id: 10, nome: 'Material 1' },
      ...mudancas.cacamba,
    },
    material: {
      id: 10,
      nome: 'Material 1',
      ativo: true,
      permitePoli: true,
      ...mudancas.material,
      compradora: { nome: 'Compradora A', ativo: true, transportadoraId: 1, ...mudancas.compradora },
    },
    materialNaColeta: mudancas.materialNaColeta ?? null,
    pesagem: { pesoBrutoKg: 12430, taraKg: 2430, ...mudancas.pesagem },
    numeroNf: mudancas.numeroNf === undefined ? 'NF-9001' : mudancas.numeroNf,
    local: { informado: FORA, foraDeOperacaoAtivos: [FORA], ...mudancas.local },
    agora: AGORA,
    dataHora: mudancas.dataHora ?? AGORA,
    dataUltimaMovimentacao: mudancas.dataUltimaMovimentacao ?? null,
  };
}

const violacao = (e: EntradaVendaColeta) => avaliarVendaColeta(e).violacao;
const resultado = (e: EntradaVendaColeta) => {
  const r = avaliarVendaColeta(e);
  if (!r.resultado) throw new Error(`Deveria ter sido aceito, mas veio: ${r.violacao?.codigo}`);
  return r.resultado;
};

describe('avaliarVendaColeta', () => {
  it('aceita a venda da caçamba cheia e devolve o que gravar', () => {
    expect(avaliarVendaColeta(entrada())).toEqual({
      resultado: { pesoLiquidoKg: 10000, materialId: 10, localDestinoId: FORA.id, avisos: [] },
    });
  });

  it('aceita a caçamba de giro vazia que encheu no pátio, com o material informado e sem aviso', () => {
    const r = resultado(
      entrada({
        cacamba: { statusCarga: 'VAZIA', materialAtual: null },
        material: { id: 11, nome: 'Material 2' },
      }),
    );
    expect(r).toEqual({ pesoLiquidoKg: 10000, materialId: 11, localDestinoId: FORA.id, avisos: [] });
  });

  it('aceita a cheia somente-fixa: o perfil só impede a venda quando ela consta como vazia', () => {
    expect(violacao(entrada({ cacamba: { perfilUso: 'SOMENTE_FIXA' } }))).toBeUndefined();
  });

  it.each([
    ['somente-fixa', 'SOMENTE_FIXA'],
    ['de giro', 'GIRO_SUBCONTRATADA'],
  ] as const)('aceita a caçamba %s em enchimento na baia: a troca de fixas vende a cheia', (_nome, perfilUso) => {
    const r = resultado(entrada({ cacamba: { statusCarga: 'EM_ENCHIMENTO', perfilUso } }));
    expect(r).toEqual({ pesoLiquidoKg: 10000, materialId: 10, localDestinoId: FORA.id, avisos: [] });
  });

  it('calcula o líquido sem erro de ponto flutuante', () => {
    expect(resultado(entrada({ pesagem: { pesoBrutoKg: 12430.3, taraKg: 2430.1 } })).pesoLiquidoKg).toBe(10000.2);
    expect(resultado(entrada({ pesagem: { pesoBrutoKg: 8.2, taraKg: 0.57 } })).pesoLiquidoKg).toBe(7.63);
  });

  describe('a caçamba precisa poder ser vendida', () => {
    it('recusa caçamba que ainda está na subcontratada, citando qual (estado, 409)', () => {
      const v = violacao(
        entrada({
          cacamba: { statusCarga: 'EM_ENCHIMENTO', subcontratadaAtual: { nome: 'Subcontratada 2' } },
        }),
      );
      expect(v).toMatchObject({ codigo: 'CACAMBA_AINDA_NA_SUBCONTRATADA', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain('R010');
      expect(v?.mensagem).toContain('Subcontratada 2');
    });

    it('recusa caçamba que já foi coletada (estado, 409)', () => {
      const v = violacao(entrada({ cacamba: { statusCarga: 'COLETADA' } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_JA_COLETADA', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain('R010');
    });

    it('recusa caçamba bloqueada por divergência, mandando corrigir a NF (estado, 409)', () => {
      const v = violacao(entrada({ cacamba: { bloqueada: true } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_BLOQUEADA_PARA_VENDA', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain('R010');
      expect(v?.mensagem).toContain('corrija a NF');
    });

    it('recusa a somente-fixa que consta como vazia (regra, 422)', () => {
      const v = violacao(
        entrada({ cacamba: { statusCarga: 'VAZIA', perfilUso: 'SOMENTE_FIXA', materialAtual: null } }),
      );
      expect(v).toMatchObject({ codigo: 'CACAMBA_SOMENTE_FIXA', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('R010');
    });
  });

  describe('o material', () => {
    it('o material que a caçamba já leva não é conferido de novo', () => {
      // inativo, compradora inativa, de outro proprietário e só de roll-on em caçamba poli: já foi aceito antes
      const e = entrada({
        cacamba: { tipoRecipiente: 'POLI_ECOLOGICA' },
        material: { ativo: false, permitePoli: false },
        compradora: { ativo: false, transportadoraId: 99 },
      });
      expect(violacao(e)).toBeUndefined();
    });

    it('recusa o material escolhido que está inativo', () => {
      const v = violacao(entrada({ material: { id: 11, nome: 'Material 2', ativo: false } }));
      expect(v).toMatchObject({ codigo: 'MATERIAL_INATIVO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('Material 2');
    });

    it('recusa o material escolhido cuja compradora está inativa', () => {
      const v = violacao(entrada({ material: { id: 11 }, compradora: { ativo: false } }));
      expect(v).toMatchObject({ codigo: 'COMPRADORA_INATIVA', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('Compradora A');
    });

    it('recusa o material escolhido cuja compradora não atende o proprietário da caçamba', () => {
      const v = violacao(entrada({ material: { id: 11 }, compradora: { transportadoraId: 2 } }));
      expect(v).toMatchObject({ codigo: 'MATERIAL_DE_OUTRO_PROPRIETARIO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('R010');
    });

    it('recusa o material escolhido só de roll-on em caçamba poli, mas aceita em roll-on', () => {
      const v = violacao(
        entrada({
          cacamba: { tipoRecipiente: 'POLI_CONVENCIONAL' },
          material: { id: 11, permitePoli: false },
        }),
      );
      expect(v).toMatchObject({ codigo: 'MATERIAL_SO_ROLL_ON', tipo: 'REGRA' });
      expect(violacao(entrada({ material: { id: 11, permitePoli: false } }))).toBeUndefined();
    });

    it('a vazia, que não tem material, confere o que for informado', () => {
      const vazia = { statusCarga: 'VAZIA', materialAtual: null } as const;
      expect(violacao(entrada({ cacamba: vazia, material: { ativo: false } }))?.codigo).toBe('MATERIAL_INATIVO');
      expect(violacao(entrada({ cacamba: vazia, compradora: { transportadoraId: 2 } }))?.codigo).toBe(
        'MATERIAL_DE_OUTRO_PROPRIETARIO',
      );
    });

    it('avisa quando o material informado é diferente do que a caçamba leva', () => {
      const r = resultado(entrada({ material: { id: 11, nome: 'Material 2' } }));
      expect(r.materialId).toBe(11);
      expect(r.avisos).toEqual([
        {
          codigo: 'MATERIAL_DIFERENTE_DO_DA_CACAMBA',
          mensagem: 'A caçamba R010 estava com Material 1 e a venda informa Material 2.',
        },
      ]);
    });

    describe('material vendido com outro nome', () => {
      const contaminado = { id: 12, nome: 'Material 1 Contaminado' };

      it('registra a venda com o nome de venda e avisa', () => {
        const r = resultado(entrada({ materialNaColeta: contaminado }));
        expect(r.materialId).toBe(12);
        expect(r.avisos).toEqual([
          {
            codigo: 'MATERIAL_COM_NOME_DE_VENDA',
            mensagem:
              'O material Material 1 é vendido como Material 1 Contaminado: a venda ficou registrada com esse nome.',
          },
        ]);
      });

      it('sem a regra de coleta, registra o próprio material', () => {
        expect(resultado(entrada({ materialNaColeta: null })).materialId).toBe(10);
      });

      it('com material diferente e nome de venda, avisa as duas coisas, nessa ordem', () => {
        const r = resultado(entrada({ material: { id: 11, nome: 'Material 2' }, materialNaColeta: contaminado }));
        expect(r.avisos.map((a) => a.codigo)).toEqual([
          'MATERIAL_DIFERENTE_DO_DA_CACAMBA',
          'MATERIAL_COM_NOME_DE_VENDA',
        ]);
        expect(r.materialId).toBe(12);
      });

      it('o nome de venda não substitui a conferência do material escolhido', () => {
        const v = violacao(entrada({ material: { id: 11, ativo: false }, materialNaColeta: contaminado }));
        expect(v?.codigo).toBe('MATERIAL_INATIVO');
      });
    });
  });

  describe('a pesagem confirma a carga', () => {
    it.each([
      ['igual à tara', 2430],
      ['menor que a tara', 100],
    ])('recusa peso bruto %s, citando os dois pesos', (_nome, pesoBrutoKg) => {
      const v = violacao(entrada({ pesagem: { pesoBrutoKg } }));
      expect(v).toMatchObject({ codigo: 'PESO_LIQUIDO_INVALIDO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('2.430,00');
      expect(v?.mensagem).toContain(pesoBrutoKg.toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
      expect(v?.mensagem).not.toContain('consta como vazia');
    });

    it('na caçamba que consta como vazia, a mensagem explica que a carga precisa ser confirmada', () => {
      const v = violacao(
        entrada({
          cacamba: { statusCarga: 'VAZIA', materialAtual: null },
          pesagem: { pesoBrutoKg: 2430 },
        }),
      );
      expect(v).toMatchObject({ codigo: 'PESO_LIQUIDO_INVALIDO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('consta como vazia');
    });

    it('aceita um centésimo de quilo acima da tara', () => {
      expect(resultado(entrada({ pesagem: { pesoBrutoKg: 2430.01 } })).pesoLiquidoKg).toBe(0.01);
    });

    it('usa a tara da viagem, não a do cadastro', () => {
      expect(resultado(entrada({ pesagem: { pesoBrutoKg: 12430, taraKg: 2400 } })).pesoLiquidoKg).toBe(10030);
    });
  });

  describe('a NF da venda', () => {
    it('com o número informado, não há aviso', () => {
      expect(resultado(entrada({ numeroNf: 'NF-9001' })).avisos).toEqual([]);
    });

    it('sem o número, a venda é aceita e avisa que a NF ficou pendente', () => {
      const r = resultado(entrada({ numeroNf: null }));
      expect(r.avisos).toEqual([
        {
          codigo: 'NF_PENDENTE',
          mensagem:
            'A venda da caçamba R010 foi registrada sem NF: ela fica como NF pendente até o número ser informado.',
        },
      ]);
    });

    it('os três avisos saem na ordem: material diferente, nome de venda, NF pendente', () => {
      const r = resultado(
        entrada({
          material: { id: 11, nome: 'Material 2' },
          materialNaColeta: { id: 12, nome: 'Material 2 Contaminado' },
          numeroNf: null,
        }),
      );
      expect(r.avisos.map((a) => a.codigo)).toEqual([
        'MATERIAL_DIFERENTE_DO_DA_CACAMBA',
        'MATERIAL_COM_NOME_DE_VENDA',
        'NF_PENDENTE',
      ]);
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

    it('recusa venda anterior à última movimentação e cita quando foi', () => {
      const v = violacao(
        entrada({
          dataHora: new Date('2026-11-01T10:00:00.000Z'),
          dataUltimaMovimentacao: new Date('2026-11-01T10:00:01.000Z'),
        }),
      );
      expect(v).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('01/11/2026');
    });

    it('aceita venda no mesmo instante da última movimentação', () => {
      const instante = new Date('2026-11-01T10:00:00.000Z');
      expect(violacao(entrada({ dataHora: instante, dataUltimaMovimentacao: instante }))).toBeUndefined();
    });
  });

  describe('o local de destino', () => {
    it('aceita o local fora de operação informado', () => {
      expect(resultado(entrada({ local: { informado: { ...FORA, id: 9 } } })).localDestinoId).toBe(9);
    });

    it('recusa o local inativo', () => {
      const v = violacao(entrada({ local: { informado: { ...FORA, ativo: false } } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_INATIVO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('Fora de Operação');
    });

    it.each([
      ['VAZIAS_GIRO', 'de vazias'],
      ['FIXAS', 'de fixas'],
      ['CHEIAS_VENDA', 'de cheias'],
      ['MISTO', 'misto'],
    ] as const)('recusa local %s, que não recebe caçamba coletada', (funcao, rotulo) => {
      const v = violacao(entrada({ local: { informado: { id: 3, nome: 'Pátio X', ativo: true, funcao } } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_NAO_RECEBE_COLETADA', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('Pátio X');
      expect(v?.mensagem).toContain(rotulo);
    });

    it('sem local informado, vai para o único local fora de operação ativo', () => {
      const unico = { ...FORA, id: 8, nome: 'Saída' };
      expect(resultado(entrada({ local: { informado: null, foraDeOperacaoAtivos: [unico] } })).localDestinoId).toBe(8);
    });

    it('sem local informado, ignora na lista o que estiver inativo ou não for fora de operação', () => {
      const lista = [
        { ...FORA, id: 5, ativo: false },
        { ...FORA, id: 6, funcao: 'MISTO' as const },
        { ...FORA, id: 8 },
      ];
      expect(resultado(entrada({ local: { informado: null, foraDeOperacaoAtivos: lista } })).localDestinoId).toBe(8);
    });

    it.each([
      ['nenhum local fora de operação ativo', []],
      ['mais de um local fora de operação ativo', [FORA, { ...FORA, id: 8, nome: 'Saída' }]],
    ])('sem local informado e com %s, o local passa a ser obrigatório', (_nome, foraDeOperacaoAtivos) => {
      const v = violacao(entrada({ local: { informado: null, foraDeOperacaoAtivos } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_DESTINO_OBRIGATORIO', tipo: 'REGRA' });
      expect(v?.mensagem).toContain('R010');
    });

    it('um local informado inativo é recusado mesmo havendo um destino padrão', () => {
      const v = violacao(entrada({ local: { informado: { ...FORA, ativo: false }, foraDeOperacaoAtivos: [FORA] } }));
      expect(v?.codigo).toBe('LOCAL_INATIVO');
    });
  });

  describe('quando há mais de um problema, vale a ordem das regras', () => {
    const ruinsTodos = {
      cacamba: { bloqueada: true },
      material: { id: 11, ativo: false },
      pesagem: { pesoBrutoKg: 100 },
      dataHora: new Date(AGORA.getTime() + 60 * 60 * 1000),
      local: { informado: { ...FORA, ativo: false } },
    };

    it('situação da caçamba vem antes de tudo', () => {
      expect(violacao(entrada(ruinsTodos))?.codigo).toBe('CACAMBA_BLOQUEADA_PARA_VENDA');
    });

    it('na subcontratada e coletada valem antes de bloqueada', () => {
      const naSub = {
        statusCarga: 'EM_ENCHIMENTO',
        subcontratadaAtual: { nome: 'Subcontratada 1' },
        bloqueada: true,
      } as const;
      expect(violacao(entrada({ ...ruinsTodos, cacamba: naSub }))?.codigo).toBe('CACAMBA_AINDA_NA_SUBCONTRATADA');
      expect(violacao(entrada({ ...ruinsTodos, cacamba: { statusCarga: 'COLETADA', bloqueada: true } }))?.codigo).toBe(
        'CACAMBA_JA_COLETADA',
      );
    });

    it('depois, o material', () => {
      const { cacamba: _, ...resto } = ruinsTodos;
      expect(violacao(entrada(resto))?.codigo).toBe('MATERIAL_INATIVO');
    });

    it('depois, a pesagem', () => {
      const { cacamba: _, material: __, ...resto } = ruinsTodos;
      expect(violacao(entrada(resto))?.codigo).toBe('PESO_LIQUIDO_INVALIDO');
    });

    it('depois, a data; por último, o local', () => {
      const { cacamba: _, material: __, pesagem: ___, ...resto } = ruinsTodos;
      expect(violacao(entrada(resto))?.codigo).toBe('DATA_NO_FUTURO');
      const { dataHora: ____, ...semData } = resto;
      expect(violacao(entrada(semData))?.codigo).toBe('LOCAL_INATIVO');
    });
  });
});
