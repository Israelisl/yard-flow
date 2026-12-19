import { describe, expect, it } from 'vitest';
import type { LocalDoRetorno, MaterialDoRetorno } from './retorno-cheia.regras';
import {
  avaliarCacambaQueChega,
  avaliarRetornoCompradora,
  avaliarSubstituicao,
  type CacambaQueChega,
  type EntradaRetornoCompradora,
  type FixaNaBaia,
} from './retorno-compradora.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';

const AGORA = new Date('2026-11-05T14:00:00.000Z');

const VAZIAS: LocalDoRetorno = { id: 1, nome: 'Pátio Vazias', ativo: true, funcao: 'VAZIAS_GIRO' };
const BAIA: LocalDoRetorno = { id: 2, nome: 'Pátio Fixas', ativo: true, funcao: 'FIXAS' };
const MISTO: LocalDoRetorno = { id: 4, nome: 'Pátio Misto', ativo: true, funcao: 'MISTO' };
const CHEIAS: LocalDoRetorno = { id: 3, nome: 'Pátio Cheias', ativo: true, funcao: 'CHEIAS_VENDA' };
const FORA: LocalDoRetorno = { id: 5, nome: 'Fora de Operação', ativo: true, funcao: 'FORA_OPERACAO' };

function chega(mudancas: Partial<CacambaQueChega> = {}): CacambaQueChega {
  return {
    numero: 'R030',
    tipoRecipiente: 'ROLL_ON_RETA',
    perfilUso: 'GIRO_SUBCONTRATADA',
    statusCarga: 'COLETADA',
    proprietarioId: 1,
    ...mudancas,
  };
}

function fixa(
  mudancas: {
    fixa?: Partial<Omit<FixaNaBaia, 'material'>>;
    material?: Partial<Omit<MaterialDoRetorno, 'compradora'>> | null;
    compradora?: Partial<MaterialDoRetorno['compradora']>;
  } = {},
): FixaNaBaia {
  return {
    id: 50,
    numero: 'RF01',
    tipoRecipiente: 'ROLL_ON_RETA',
    perfilUso: 'GIRO_SUBCONTRATADA',
    statusCarga: 'EM_ENCHIMENTO',
    subcontratadaAtual: null,
    local: BAIA,
    ...mudancas.fixa,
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
  };
}

function entrada(
  mudancas: {
    cacamba?: Partial<CacambaQueChega>;
    substituida?: Partial<NonNullable<EntradaRetornoCompradora['substituida']>> | null;
    local?: Partial<EntradaRetornoCompradora['local']>;
    dataHora?: Date;
    dataUltimaMovimentacao?: Date | null;
  } = {},
): EntradaRetornoCompradora {
  return {
    cacamba: chega(mudancas.cacamba),
    substituida: mudancas.substituida
      ? { fixa: fixa(), escolhidaPeloSistema: false, dataUltimaMovimentacao: null, ...mudancas.substituida }
      : null,
    local: { informado: null, vaziasAtivos: [VAZIAS], ...mudancas.local },
    agora: AGORA,
    dataHora: mudancas.dataHora ?? AGORA,
    dataUltimaMovimentacao: mudancas.dataUltimaMovimentacao ?? null,
  };
}
const troca = (s: Partial<NonNullable<EntradaRetornoCompradora['substituida']>> = {}) => ({ fixa: fixa(), ...s });

const violacao = (e: EntradaRetornoCompradora) => avaliarRetornoCompradora(e).violacao;
const resultado = (e: EntradaRetornoCompradora) => {
  const r = avaliarRetornoCompradora(e);
  if (!r.resultado) throw new Error(`Deveria ter sido aceito, mas veio: ${r.violacao?.codigo}`);
  return r.resultado;
};

describe('avaliarRetornoCompradora — volta para as vazias de giro', () => {
  it('aceita a coletada e a manda para o único local de vazias ativo, sem aviso', () => {
    expect(avaliarRetornoCompradora(entrada())).toEqual({
      resultado: { troca: false, localDestinoId: VAZIAS.id, avisos: [] },
    });
  });

  it.each([
    ['vazia', 'VAZIA'],
    ['em enchimento', 'EM_ENCHIMENTO'],
    ['cheia para venda', 'CHEIA_P_VENDA'],
  ] as const)('recusa a caçamba %s: só a coletada volta da compradora (409)', (rotulo, statusCarga) => {
    const v = violacao(entrada({ cacamba: { statusCarga } }));
    expect(v).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_COLETADA', tipo: 'ESTADO' });
    expect(v?.mensagem).toBe(`A caçamba R030 consta como ${rotulo}: só caçamba coletada volta da compradora.`);
  });

  it('a situação vem antes de tudo: a não coletada é recusada mesmo com local inválido e data no futuro', () => {
    const v = violacao(
      entrada({
        cacamba: { statusCarga: 'VAZIA' },
        local: { informado: { ...CHEIAS, ativo: false } },
        dataHora: new Date(AGORA.getTime() + 60 * 60 * 1000),
      }),
    );
    expect(v?.codigo).toBe('CACAMBA_NAO_ESTA_COLETADA');
  });

  it('a somente-fixa não volta para as vazias: sem fixa a substituir, a substituída é obrigatória (422)', () => {
    const v = violacao(entrada({ cacamba: { perfilUso: 'SOMENTE_FIXA' } }));
    expect(v).toMatchObject({ codigo: 'CACAMBA_SUBSTITUIDA_OBRIGATORIA', tipo: 'REGRA' });
    expect(v?.mensagem).toContain('R030 é somente-fixa');
  });

  it('a somente-fixa não coletada é recusada pela situação, antes da substituída', () => {
    expect(violacao(entrada({ cacamba: { perfilUso: 'SOMENTE_FIXA', statusCarga: 'VAZIA' } }))?.codigo).toBe(
      'CACAMBA_NAO_ESTA_COLETADA',
    );
  });

  describe('o local de destino', () => {
    it('com um local de vazias informado, a caçamba vai para ele', () => {
      const outro: LocalDoRetorno = { ...VAZIAS, id: 9, nome: 'Outro de Vazias' };
      expect(resultado(entrada({ local: { informado: outro, vaziasAtivos: [] } })).localDestinoId).toBe(9);
    });

    it('local informado inativo → 422', () => {
      const v = violacao(entrada({ local: { informado: { ...VAZIAS, ativo: false } } }));
      expect(v).toMatchObject({
        codigo: 'LOCAL_INATIVO',
        tipo: 'REGRA',
        mensagem: 'O local Pátio Vazias está inativo.',
      });
    });

    it.each([
      ['de cheias', CHEIAS],
      ['fora de operação', FORA],
    ])('local %s não recebe caçamba vazia (422)', (rotulo, informado) => {
      const v = violacao(entrada({ local: { informado } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_NAO_RECEBE_VAZIA', tipo: 'REGRA' });
      expect(v?.mensagem).toBe(
        `O local ${informado.nome} é ${rotulo} e não recebe caçamba vazia: use um local de vazias.`,
      );
    });

    it.each([BAIA, MISTO])('local de baia ($nome) explica que a entrada na baia é pela troca de fixas', (informado) => {
      const v = violacao(entrada({ local: { informado } }));
      expect(v?.codigo).toBe('LOCAL_NAO_RECEBE_VAZIA');
      expect(v?.mensagem).toBe(
        `Para a caçamba R030 entrar na baia de ${informado.nome}, informe a fixa que ela substitui (troca de fixas).`,
      );
    });

    it('sem local, ignora o inativo e o de outra função e usa o único de vazias ativo', () => {
      const r = resultado(entrada({ local: { vaziasAtivos: [{ ...VAZIAS, id: 8, ativo: false }, CHEIAS, VAZIAS] } }));
      expect(r.localDestinoId).toBe(VAZIAS.id);
    });

    it.each([
      ['nenhum', []],
      ['mais de um', [VAZIAS, { ...VAZIAS, id: 8, nome: 'Outro de Vazias' }]],
    ])('sem local e com %s local de vazias ativo → 422', (_n, vaziasAtivos) => {
      const v = violacao(entrada({ local: { vaziasAtivos } }));
      expect(v).toMatchObject({ codigo: 'LOCAL_DESTINO_OBRIGATORIO', tipo: 'REGRA' });
      expect(v?.mensagem).toBe(
        'Informe o local de destino da caçamba R030: não há um único local de vazias ativo para recebê-la.',
      );
    });

    it('a data é conferida antes do local', () => {
      const v = violacao(
        entrada({
          local: { informado: CHEIAS },
          dataHora: new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS + 1),
        }),
      );
      expect(v?.codigo).toBe('DATA_NO_FUTURO');
    });
  });

  describe('a data', () => {
    it('aceita até 5 minutos à frente (relógio do aparelho) e recusa além disso', () => {
      expect(violacao(entrada({ dataHora: new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS) }))).toBeUndefined();
      expect(violacao(entrada({ dataHora: new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS + 1) }))).toMatchObject({
        codigo: 'DATA_NO_FUTURO',
        tipo: 'REGRA',
        mensagem: 'A data e a hora do retorno não podem estar no futuro.',
      });
    });

    it('aceita a mesma hora da última movimentação e recusa a anterior', () => {
      const ultima = new Date('2026-11-04T10:00:00.000Z');
      expect(violacao(entrada({ dataHora: ultima, dataUltimaMovimentacao: ultima }))).toBeUndefined();
      const v = violacao(entrada({ dataHora: new Date(ultima.getTime() - 1), dataUltimaMovimentacao: ultima }));
      expect(v).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO', tipo: 'REGRA' });
      expect(v?.mensagem).toBe(
        'O retorno não pode ser anterior à última movimentação da caçamba R030 (04/11/2026, 07:00).',
      );
    });
  });
});

describe('avaliarRetornoCompradora — troca de fixas', () => {
  it('aceita a troca: a que chega assume o local e o material da fixa, que fica cheia para venda', () => {
    expect(avaliarRetornoCompradora(entrada({ substituida: troca() }))).toEqual({
      resultado: {
        troca: true,
        localDestinoId: BAIA.id,
        materialId: 10,
        substituidaId: 50,
        avisos: [
          {
            codigo: 'FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA',
            mensagem:
              'A caçamba R030 entrou no lugar da RF01 em Pátio Fixas, com Material 1; a RF01 ficou cheia para venda.',
          },
        ],
      },
    });
  });

  it('aceita a fixa em local misto, que também tem baias', () => {
    const r = resultado(entrada({ substituida: troca({ fixa: fixa({ fixa: { local: MISTO } }) }) }));
    expect(r).toMatchObject({ troca: true, localDestinoId: MISTO.id });
  });

  it('a somente-fixa entra no lugar de outra somente-fixa', () => {
    const r = resultado(
      entrada({
        cacamba: { perfilUso: 'SOMENTE_FIXA' },
        substituida: troca({ fixa: fixa({ fixa: { perfilUso: 'SOMENTE_FIXA' } }) }),
      }),
    );
    expect(r.troca).toBe(true);
  });

  it('quando o sistema escolheu a fixa, avisa antes do aviso da troca', () => {
    const r = resultado(entrada({ substituida: troca({ escolhidaPeloSistema: true }) }));
    expect(r.avisos).toEqual([
      {
        codigo: 'SUBSTITUIDA_ESCOLHIDA_PELO_SISTEMA',
        mensagem: 'A caçamba RF01 era a única fixa que a R030 podia substituir.',
      },
      expect.objectContaining({ codigo: 'FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA' }),
    ]);
  });

  it('o local informado é ignorado na troca: vale a baia da fixa', () => {
    const r = resultado(entrada({ substituida: troca(), local: { informado: CHEIAS, vaziasAtivos: [] } }));
    expect(r.localDestinoId).toBe(BAIA.id);
  });

  it('a situação da que chega vem antes da fixa', () => {
    const v = violacao(
      entrada({
        cacamba: { statusCarga: 'VAZIA' },
        substituida: troca({ fixa: fixa({ fixa: { statusCarga: 'COLETADA' } }) }),
      }),
    );
    expect(v?.codigo).toBe('CACAMBA_NAO_ESTA_COLETADA');
  });

  it('a fixa é conferida antes da data', () => {
    const v = violacao(
      entrada({
        substituida: troca({ fixa: fixa({ fixa: { tipoRecipiente: 'ROLL_ON_ECOLOGICA' } }) }),
        dataHora: new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS + 1),
      }),
    );
    expect(v?.codigo).toBe('TIPO_DIFERENTE_DA_SUBSTITUIDA');
  });

  describe('a data', () => {
    const ultima = new Date('2026-11-04T10:00:00.000Z');

    it('não pode ser no futuro', () => {
      const v = violacao(
        entrada({ substituida: troca(), dataHora: new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS + 1) }),
      );
      expect(v?.codigo).toBe('DATA_NO_FUTURO');
    });

    it('não pode ser anterior à última movimentação da que chega', () => {
      const v = violacao(
        entrada({
          substituida: troca(),
          dataHora: new Date(ultima.getTime() - 1),
          dataUltimaMovimentacao: ultima,
        }),
      );
      expect(v?.mensagem).toContain('caçamba R030');
    });

    it('aceita a mesma hora da última movimentação da fixa e recusa a anterior', () => {
      expect(
        violacao(entrada({ substituida: troca({ dataUltimaMovimentacao: ultima }), dataHora: ultima })),
      ).toBeUndefined();
      const v = violacao(
        entrada({
          substituida: troca({ dataUltimaMovimentacao: ultima }),
          dataHora: new Date(ultima.getTime() - 1),
        }),
      );
      expect(v).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO', tipo: 'REGRA' });
      expect(v?.mensagem).toBe(
        'A troca não pode ser anterior à última movimentação da caçamba RF01 (04/11/2026, 07:00).',
      );
    });
  });
});

describe('avaliarCacambaQueChega', () => {
  it('aceita a coletada e recusa as demais (409)', () => {
    expect(avaliarCacambaQueChega(chega())).toBeNull();
    for (const statusCarga of ['VAZIA', 'EM_ENCHIMENTO', 'CHEIA_P_VENDA'] as const) {
      expect(avaliarCacambaQueChega(chega({ statusCarga }))).toMatchObject({
        codigo: 'CACAMBA_NAO_ESTA_COLETADA',
        tipo: 'ESTADO',
      });
    }
  });
});

describe('avaliarSubstituicao', () => {
  it('aceita a fixa de mesmo tipo e perfil, com material do proprietário da que chega', () => {
    expect(avaliarSubstituicao(chega(), fixa())).toBeNull();
  });

  describe('a fixa precisa estar em enchimento numa baia', () => {
    it('na subcontratada → 409', () => {
      const v = avaliarSubstituicao(chega(), fixa({ fixa: { subcontratadaAtual: { nome: 'Sub 1' }, local: null } }));
      expect(v).toEqual({
        codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
        tipo: 'ESTADO',
        mensagem: 'A caçamba RF01 está na subcontratada Sub 1, e não numa baia do pátio.',
      });
    });

    it.each([
      ['vazia', 'VAZIA'],
      ['cheia para venda', 'CHEIA_P_VENDA'],
      ['coletada', 'COLETADA'],
    ] as const)('%s → 409', (rotulo, statusCarga) => {
      const v = avaliarSubstituicao(chega(), fixa({ fixa: { statusCarga } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA', tipo: 'ESTADO' });
      expect(v?.mensagem).toBe(
        `A caçamba RF01 consta como ${rotulo}: só uma fixa em enchimento na baia pode ser substituída.`,
      );
    });

    it.each([
      ['de vazias', VAZIAS],
      ['de cheias', CHEIAS],
      ['fora de operação', FORA],
    ])('em enchimento num local %s → 409', (_r, local) => {
      const v = avaliarSubstituicao(chega(), fixa({ fixa: { local } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA', tipo: 'ESTADO' });
      expect(v?.mensagem).toBe('A caçamba RF01 não está num local de fixas nem misto, então não ocupa uma baia.');
    });

    it('sem local nem subcontratada (situação que não deveria existir) → 409', () => {
      expect(avaliarSubstituicao(chega(), fixa({ fixa: { local: null } }))?.codigo).toBe(
        'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
      );
    });

    it('sem material registrado → 409', () => {
      const v = avaliarSubstituicao(chega(), fixa({ material: null }));
      expect(v).toEqual({
        codigo: 'CACAMBA_SUBSTITUIDA_SEM_MATERIAL',
        tipo: 'ESTADO',
        mensagem: 'A caçamba RF01 não tem material registrado: não há material para a caçamba R030 assumir.',
      });
    });
  });

  describe('a troca é entre caçambas compatíveis', () => {
    it('somente-fixa no lugar de uma de giro → 422', () => {
      const v = avaliarSubstituicao(chega({ perfilUso: 'SOMENTE_FIXA' }), fixa());
      expect(v).toEqual({
        codigo: 'PERFIL_DIFERENTE_DA_SUBSTITUIDA',
        tipo: 'REGRA',
        mensagem: 'A caçamba R030 é somente-fixa e só entra no lugar de outra somente-fixa; a RF01 é de giro.',
      });
    });

    it('de giro no lugar de uma somente-fixa → 422', () => {
      const v = avaliarSubstituicao(chega(), fixa({ fixa: { perfilUso: 'SOMENTE_FIXA' } }));
      expect(v).toEqual({
        codigo: 'PERFIL_DIFERENTE_DA_SUBSTITUIDA',
        tipo: 'REGRA',
        mensagem: 'A caçamba RF01 é somente-fixa e só é substituída por outra somente-fixa; a R030 é de giro.',
      });
    });

    it.each([
      ['ROLL_ON_ECOLOGICA', 'roll-on ecológica'],
      ['POLI_ECOLOGICA', 'poli ecológica'],
      ['POLI_CONVENCIONAL', 'poli convencional'],
    ] as const)('tipo diferente (%s) → 422, inclusive entre somente-fixas', (tipoRecipiente, rotulo) => {
      const v = avaliarSubstituicao(
        chega({ perfilUso: 'SOMENTE_FIXA' }),
        fixa({ fixa: { tipoRecipiente, perfilUso: 'SOMENTE_FIXA' } }),
      );
      expect(v).toEqual({
        codigo: 'TIPO_DIFERENTE_DA_SUBSTITUIDA',
        tipo: 'REGRA',
        mensagem: `A caçamba R030 é roll-on reta e a RF01 é ${rotulo}: a troca é só entre caçambas do mesmo tipo.`,
      });
    });

    it('o perfil é conferido antes do tipo', () => {
      const v = avaliarSubstituicao(
        chega({ perfilUso: 'SOMENTE_FIXA' }),
        fixa({ fixa: { tipoRecipiente: 'POLI_ECOLOGICA' } }),
      );
      expect(v?.codigo).toBe('PERFIL_DIFERENTE_DA_SUBSTITUIDA');
    });
  });

  describe('o material da fixa passa para a que chega e é conferido', () => {
    it('material inativo → 422', () => {
      expect(avaliarSubstituicao(chega(), fixa({ material: { ativo: false } }))).toEqual({
        codigo: 'MATERIAL_INATIVO',
        tipo: 'REGRA',
        mensagem: 'O material Material 1, da caçamba RF01, está inativo.',
      });
    });

    it('compradora inativa → 422', () => {
      expect(avaliarSubstituicao(chega(), fixa({ compradora: { ativo: false } }))).toEqual({
        codigo: 'COMPRADORA_INATIVA',
        tipo: 'REGRA',
        mensagem: 'A compradora Compradora A, do material Material 1, está inativa.',
      });
    });

    it('compradora que não atende o proprietário da que chega → 422', () => {
      expect(avaliarSubstituicao(chega({ proprietarioId: 2 }), fixa())).toEqual({
        codigo: 'MATERIAL_DE_OUTRO_PROPRIETARIO',
        tipo: 'REGRA',
        mensagem:
          'O material Material 1 não pode ser usado na caçamba R030: a compradora Compradora A não atende o proprietário dela.',
      });
    });

    it('material só de roll-on em caçamba poli → 422; em roll-on passa', () => {
      const poli = { tipoRecipiente: 'POLI_ECOLOGICA' } as const;
      expect(avaliarSubstituicao(chega(poli), fixa({ fixa: poli, material: { permitePoli: false } }))).toEqual({
        codigo: 'MATERIAL_SO_ROLL_ON',
        tipo: 'REGRA',
        mensagem: 'O material Material 1 só pode ir em caçamba roll-on, e a R030 é poli.',
      });
      expect(avaliarSubstituicao(chega(), fixa({ material: { permitePoli: false } }))).toBeNull();
    });

    it('baia inativa → 422', () => {
      expect(avaliarSubstituicao(chega(), fixa({ fixa: { local: { ...BAIA, ativo: false } } }))).toEqual({
        codigo: 'LOCAL_INATIVO',
        tipo: 'REGRA',
        mensagem: 'O local Pátio Fixas, da caçamba RF01, está inativo.',
      });
    });

    it('as conferências seguem a ordem: material, compradora, proprietário, roll-on, baia', () => {
      const tudoErrado = fixa({
        fixa: { tipoRecipiente: 'POLI_ECOLOGICA', local: { ...BAIA, ativo: false } },
        material: { ativo: false, permitePoli: false },
        compradora: { ativo: false, transportadoraId: 2 },
      });
      const poli = chega({ tipoRecipiente: 'POLI_ECOLOGICA' });
      expect(avaliarSubstituicao(poli, tudoErrado)?.codigo).toBe('MATERIAL_INATIVO');
      expect(
        avaliarSubstituicao(poli, { ...tudoErrado, material: { ...tudoErrado.material!, ativo: true } })?.codigo,
      ).toBe('COMPRADORA_INATIVA');
      const comCompradoraAtiva = {
        ...tudoErrado,
        material: {
          ...tudoErrado.material!,
          ativo: true,
          compradora: { ...tudoErrado.material!.compradora, ativo: true },
        },
      };
      expect(avaliarSubstituicao(poli, comCompradoraAtiva)?.codigo).toBe('MATERIAL_DE_OUTRO_PROPRIETARIO');
      const doProprietario = {
        ...comCompradoraAtiva,
        material: {
          ...comCompradoraAtiva.material,
          compradora: { ...comCompradoraAtiva.material.compradora, transportadoraId: 1 },
        },
      };
      expect(avaliarSubstituicao(poli, doProprietario)?.codigo).toBe('MATERIAL_SO_ROLL_ON');
      expect(
        avaliarSubstituicao(poli, { ...doProprietario, material: { ...doProprietario.material, permitePoli: true } })
          ?.codigo,
      ).toBe('LOCAL_INATIVO');
    });

    it('a situação da fixa é conferida antes da compatibilidade', () => {
      const v = avaliarSubstituicao(
        chega({ perfilUso: 'SOMENTE_FIXA' }),
        fixa({ fixa: { statusCarga: 'VAZIA' }, material: null }),
      );
      expect(v?.codigo).toBe('CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA');
      expect(avaliarSubstituicao(chega({ perfilUso: 'SOMENTE_FIXA' }), fixa({ material: null }))?.codigo).toBe(
        'CACAMBA_SUBSTITUIDA_SEM_MATERIAL',
      );
    });
  });
});
