import { describe, expect, it } from 'vitest';
import { EntradaSaidaVazia, TOLERANCIA_RELOGIO_MS, validarSaidaVazia } from './saida-vazia.regras';

const AGORA = new Date('2026-11-02T14:00:00.000Z');

function entrada(
  mudancas: {
    cacamba?: Partial<EntradaSaidaVazia['cacamba']>;
    subcontratada?: Partial<EntradaSaidaVazia['subcontratada']>;
    material?: Partial<Omit<EntradaSaidaVazia['material'], 'compradora'>>;
    compradora?: Partial<EntradaSaidaVazia['material']['compradora']>;
    dataHora?: Date;
    dataUltimaMovimentacao?: Date | null;
  } = {},
): EntradaSaidaVazia {
  return {
    cacamba: {
      numero: 'R001',
      tipoRecipiente: 'ROLL_ON_ECOLOGICA',
      perfilUso: 'GIRO_SUBCONTRATADA',
      statusCarga: 'VAZIA',
      proprietarioId: 1,
      subcontratadaAtual: null,
      ...mudancas.cacamba,
    },
    subcontratada: { nome: 'Subcontratada 1', ativo: true, ...mudancas.subcontratada },
    material: {
      nome: 'Material 1',
      ativo: true,
      permitePoli: true,
      ...mudancas.material,
      compradora: { nome: 'Compradora A', ativo: true, transportadoraId: 1, ...mudancas.compradora },
    },
    agora: AGORA,
    dataHora: mudancas.dataHora ?? AGORA,
    dataUltimaMovimentacao: mudancas.dataUltimaMovimentacao ?? null,
  };
}

describe('validarSaidaVazia', () => {
  it('permite a saída de uma caçamba de giro vazia com material válido', () => {
    expect(validarSaidaVazia(entrada())).toBeNull();
  });

  describe('a caçamba precisa estar em condições de sair', () => {
    it('recusa caçamba somente-fixa (regra, 422)', () => {
      const v = validarSaidaVazia(entrada({ cacamba: { perfilUso: 'SOMENTE_FIXA' } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_SOMENTE_FIXA', tipo: 'REGRA' });
    });

    it('recusa caçamba que já está numa subcontratada e diz qual (estado, 409)', () => {
      const v = validarSaidaVazia(
        entrada({
          cacamba: { statusCarga: 'EM_ENCHIMENTO', subcontratadaAtual: { nome: 'Subcontratada 2' } },
        }),
      );
      expect(v).toMatchObject({ codigo: 'CACAMBA_JA_NA_SUBCONTRATADA', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain('Subcontratada 2');
    });

    it.each([
      ['EM_ENCHIMENTO', 'em enchimento'],
      ['CHEIA_P_VENDA', 'cheia para venda'],
      ['COLETADA', 'coletada'],
    ] as const)('recusa caçamba %s no pátio, citando a situação atual', (statusCarga, rotulo) => {
      const v = validarSaidaVazia(entrada({ cacamba: { statusCarga } }));
      expect(v).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_VAZIA', tipo: 'ESTADO' });
      expect(v?.mensagem).toContain(rotulo);
    });
  });

  describe('o destino e o material precisam ser válidos', () => {
    it('recusa subcontratada inativa', () => {
      const v = validarSaidaVazia(entrada({ subcontratada: { ativo: false } }));
      expect(v).toMatchObject({ codigo: 'SUBCONTRATADA_INATIVA', tipo: 'REGRA' });
    });

    it('recusa material inativo', () => {
      const v = validarSaidaVazia(entrada({ material: { ativo: false } }));
      expect(v).toMatchObject({ codigo: 'MATERIAL_INATIVO', tipo: 'REGRA' });
    });

    it('recusa material cuja compradora está inativa', () => {
      const v = validarSaidaVazia(entrada({ compradora: { ativo: false } }));
      expect(v).toMatchObject({ codigo: 'COMPRADORA_INATIVA', tipo: 'REGRA' });
    });

    it('recusa material de compradora que atende outro proprietário', () => {
      const v = validarSaidaVazia(entrada({ compradora: { transportadoraId: 2 } }));
      expect(v).toMatchObject({ codigo: 'MATERIAL_DE_OUTRO_PROPRIETARIO', tipo: 'REGRA' });
    });

    it.each(['POLI_ECOLOGICA', 'POLI_CONVENCIONAL'] as const)(
      'recusa material só de roll-on em caçamba %s',
      (tipoRecipiente) => {
        const v = validarSaidaVazia(entrada({ cacamba: { tipoRecipiente }, material: { permitePoli: false } }));
        expect(v).toMatchObject({ codigo: 'MATERIAL_SO_ROLL_ON', tipo: 'REGRA' });
      },
    );

    it.each(['ROLL_ON_ECOLOGICA', 'ROLL_ON_RETA'] as const)(
      'aceita material só de roll-on em caçamba %s',
      (tipoRecipiente) => {
        expect(
          validarSaidaVazia(entrada({ cacamba: { tipoRecipiente }, material: { permitePoli: false } })),
        ).toBeNull();
      },
    );

    it('aceita material comum em caçamba poli', () => {
      expect(validarSaidaVazia(entrada({ cacamba: { tipoRecipiente: 'POLI_ECOLOGICA' } }))).toBeNull();
    });
  });

  describe('a data precisa fazer sentido', () => {
    it('recusa saída no futuro', () => {
      const dataHora = new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS + 1000);
      expect(validarSaidaVazia(entrada({ dataHora }))).toMatchObject({ codigo: 'DATA_NO_FUTURO', tipo: 'REGRA' });
    });

    it('aceita um pequeno adiantamento do relógio e datas passadas', () => {
      const adiantada = new Date(AGORA.getTime() + TOLERANCIA_RELOGIO_MS);
      expect(validarSaidaVazia(entrada({ dataHora: adiantada }))).toBeNull();
      expect(validarSaidaVazia(entrada({ dataHora: new Date('2026-10-01T10:00:00Z') }))).toBeNull();
    });

    it('recusa data anterior à última movimentação e mostra quando ela foi', () => {
      const v = validarSaidaVazia(
        entrada({
          dataHora: new Date('2026-11-01T10:00:00Z'),
          dataUltimaMovimentacao: new Date('2026-11-01T12:00:00Z'),
        }),
      );
      expect(v).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO', tipo: 'REGRA' });
      expect(v?.mensagem).toMatch(/01\/11\/2026/);
    });

    it('aceita data igual à da última movimentação', () => {
      const mesma = new Date('2026-11-01T12:00:00Z');
      expect(validarSaidaVazia(entrada({ dataHora: mesma, dataUltimaMovimentacao: mesma }))).toBeNull();
    });
  });

  describe('quando há mais de um problema, a ordem é sempre a mesma', () => {
    it('somente-fixa vem antes de qualquer outra coisa', () => {
      const v = validarSaidaVazia(
        entrada({
          cacamba: { perfilUso: 'SOMENTE_FIXA', statusCarga: 'COLETADA', subcontratadaAtual: { nome: 'X' } },
          subcontratada: { ativo: false },
        }),
      );
      expect(v?.codigo).toBe('CACAMBA_SOMENTE_FIXA');
    });

    it('a situação da caçamba vem antes dos problemas de cadastro', () => {
      const v = validarSaidaVazia(
        entrada({
          cacamba: { statusCarga: 'CHEIA_P_VENDA' },
          subcontratada: { ativo: false },
          material: { ativo: false },
        }),
      );
      expect(v?.codigo).toBe('CACAMBA_NAO_ESTA_VAZIA');
    });

    it('os problemas de cadastro vêm antes dos de data', () => {
      const v = validarSaidaVazia(
        entrada({
          subcontratada: { ativo: false },
          dataHora: new Date(AGORA.getTime() + 24 * 3600 * 1000),
        }),
      );
      expect(v?.codigo).toBe('SUBCONTRATADA_INATIVA');
    });
  });
});
