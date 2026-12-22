import { describe, expect, it } from 'vitest';
import { validarMovimentacaoInterna, type EntradaMovimentacaoInterna } from './movimentacao-interna.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';
import type { FuncaoLocal, StatusCarga } from './tipos';

const agora = new Date('2026-11-02T12:00:00Z');

const materialValido = (
  mudancas: Partial<NonNullable<EntradaMovimentacaoInterna['material']>> = {},
): NonNullable<EntradaMovimentacaoInterna['material']> => ({
  nome: 'Material 1',
  ativo: true,
  permitePoli: true,
  compradora: { nome: 'Compradora A', ativo: true, transportadoraId: 1 },
  ...mudancas,
});

const entrada = (mudancas: Partial<EntradaMovimentacaoInterna> = {}): EntradaMovimentacaoInterna => ({
  cacamba: {
    numero: 'R001',
    tipoRecipiente: 'ROLL_ON_RETA',
    proprietarioId: 1,
    statusCarga: 'VAZIA',
    localAtualId: 1,
    subcontratadaAtual: null,
  },
  localDestino: {
    id: 2,
    nome: 'Pátio Misto',
    funcao: 'MISTO',
    ativo: true,
  },
  material: null,
  agora,
  dataHora: agora,
  dataUltimaMovimentacao: null,
  ...mudancas,
});

describe('validarMovimentacaoInterna', () => {
  describe('combinações permitidas de status × função do local', () => {
    it.each<[StatusCarga, FuncaoLocal]>([
      ['VAZIA', 'VAZIAS_GIRO'],
      ['VAZIA', 'MISTO'],
      ['CHEIA_P_VENDA', 'CHEIAS_VENDA'],
      ['CHEIA_P_VENDA', 'MISTO'],
      ['EM_ENCHIMENTO', 'FIXAS'],
      ['EM_ENCHIMENTO', 'MISTO'],
    ])('aceita %s indo para %s', (statusCarga, funcao) => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          cacamba: {
            numero: 'R001',
            tipoRecipiente: 'ROLL_ON_RETA',
            proprietarioId: 1,
            statusCarga,
            localAtualId: 1,
            subcontratadaAtual: null,
          },
          localDestino: { id: 2, nome: 'Destino', funcao, ativo: true },
        }),
      );
      expect(violacao).toBeNull();
    });
  });

  describe('vazia para baia de fixas (material obrigatório)', () => {
    it('aceita vazia roll-on indo para fixas com material válido', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
          material: materialValido({ permitePoli: false }),
        }),
      );
      expect(violacao).toBeNull();
    });

    it('aceita vazia poli indo para fixas quando material permite poli', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          cacamba: {
            numero: 'P001',
            tipoRecipiente: 'POLI_CONVENCIONAL',
            proprietarioId: 1,
            statusCarga: 'VAZIA',
            localAtualId: 1,
            subcontratadaAtual: null,
          },
          localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
          material: materialValido({ permitePoli: true }),
        }),
      );
      expect(violacao).toBeNull();
    });

    it('recusa vazia indo para fixas sem material', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
          material: null,
        }),
      );
      expect(violacao).toMatchObject({ tipo: 'REGRA', codigo: 'MATERIAL_OBRIGATORIO' });
    });

    it('recusa material inativo, compradora inativa, outro proprietário ou só roll-on em poli', () => {
      expect(
        validarMovimentacaoInterna(
          entrada({
            localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
            material: materialValido({ ativo: false }),
          }),
        ),
      ).toMatchObject({ tipo: 'REGRA', codigo: 'MATERIAL_INATIVO' });

      expect(
        validarMovimentacaoInterna(
          entrada({
            localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
            material: materialValido({ compradora: { nome: 'Compradora A', ativo: false, transportadoraId: 1 } }),
          }),
        ),
      ).toMatchObject({ tipo: 'REGRA', codigo: 'COMPRADORA_INATIVA' });

      expect(
        validarMovimentacaoInterna(
          entrada({
            localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
            material: materialValido({ compradora: { nome: 'Compradora B', ativo: true, transportadoraId: 2 } }),
          }),
        ),
      ).toMatchObject({ tipo: 'REGRA', codigo: 'MATERIAL_DE_OUTRO_PROPRIETARIO' });

      expect(
        validarMovimentacaoInterna(
          entrada({
            cacamba: {
              numero: 'P001',
              tipoRecipiente: 'POLI_CONVENCIONAL',
              proprietarioId: 1,
              statusCarga: 'VAZIA',
              localAtualId: 1,
              subcontratadaAtual: null,
            },
            localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
            material: materialValido({ permitePoli: false }),
          }),
        ),
      ).toMatchObject({ tipo: 'REGRA', codigo: 'MATERIAL_SO_ROLL_ON' });
    });

    it('recusa informar material quando não é vazia indo para fixas', () => {
      expect(
        validarMovimentacaoInterna(
          entrada({
            localDestino: { id: 2, nome: 'Pátio Misto', funcao: 'MISTO', ativo: true },
            material: materialValido(),
          }),
        ),
      ).toMatchObject({ tipo: 'REGRA', codigo: 'MATERIAL_NAO_PERMITIDO' });

      expect(
        validarMovimentacaoInterna(
          entrada({
            cacamba: {
              numero: 'R001',
              tipoRecipiente: 'ROLL_ON_RETA',
              proprietarioId: 1,
              statusCarga: 'EM_ENCHIMENTO',
              localAtualId: 1,
              subcontratadaAtual: null,
            },
            localDestino: { id: 3, nome: 'Baia Fixas', funcao: 'FIXAS', ativo: true },
            material: materialValido(),
          }),
        ),
      ).toMatchObject({ tipo: 'REGRA', codigo: 'MATERIAL_NAO_PERMITIDO' });
    });
  });

  describe('estado da caçamba (409)', () => {
    it('recusa caçamba em subcontratada', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          cacamba: {
            numero: 'R010',
            tipoRecipiente: 'ROLL_ON_RETA',
            proprietarioId: 1,
            statusCarga: 'EM_ENCHIMENTO',
            localAtualId: null,
            subcontratadaAtual: { nome: 'Subcontratada 1' },
          },
        }),
      );
      expect(violacao).toMatchObject({ tipo: 'ESTADO', codigo: 'CACAMBA_NA_SUBCONTRATADA' });
    });

    it('recusa caçamba coletada', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          cacamba: {
            numero: 'R030',
            tipoRecipiente: 'ROLL_ON_RETA',
            proprietarioId: 1,
            statusCarga: 'COLETADA',
            localAtualId: 5,
            subcontratadaAtual: null,
          },
        }),
      );
      expect(violacao).toMatchObject({ tipo: 'ESTADO', codigo: 'CACAMBA_COLETADA' });
    });

    it('recusa caçamba sem local no pátio', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          cacamba: {
            numero: 'R001',
            tipoRecipiente: 'ROLL_ON_RETA',
            proprietarioId: 1,
            statusCarga: 'VAZIA',
            localAtualId: null,
            subcontratadaAtual: null,
          },
        }),
      );
      expect(violacao).toMatchObject({ tipo: 'ESTADO', codigo: 'CACAMBA_SEM_LOCAL' });
    });
  });

  describe('local de destino (422)', () => {
    it('recusa local inativo', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({ localDestino: { id: 2, nome: 'Pátio Antigo', funcao: 'MISTO', ativo: false } }),
      );
      expect(violacao).toMatchObject({ tipo: 'REGRA', codigo: 'LOCAL_INATIVO' });
    });

    it('recusa transferir para o mesmo local atual', () => {
      const violacao = validarMovimentacaoInterna(
        entrada({ localDestino: { id: 1, nome: 'Pátio Vazias', funcao: 'VAZIAS_GIRO', ativo: true } }),
      );
      expect(violacao).toMatchObject({ tipo: 'REGRA', codigo: 'MESMO_LOCAL' });
    });

    it.each<[StatusCarga, FuncaoLocal]>([
      ['VAZIA', 'CHEIAS_VENDA'],
      ['VAZIA', 'FORA_OPERACAO'],
      ['CHEIA_P_VENDA', 'VAZIAS_GIRO'],
      ['CHEIA_P_VENDA', 'FIXAS'],
      ['CHEIA_P_VENDA', 'FORA_OPERACAO'],
      ['EM_ENCHIMENTO', 'VAZIAS_GIRO'],
      ['EM_ENCHIMENTO', 'CHEIAS_VENDA'],
      ['EM_ENCHIMENTO', 'FORA_OPERACAO'],
    ])('recusa %s indo para %s', (statusCarga, funcao) => {
      const violacao = validarMovimentacaoInterna(
        entrada({
          cacamba: {
            numero: 'R001',
            tipoRecipiente: 'ROLL_ON_RETA',
            proprietarioId: 1,
            statusCarga,
            localAtualId: 1,
            subcontratadaAtual: null,
          },
          localDestino: { id: 2, nome: 'Destino', funcao, ativo: true },
        }),
      );
      expect(violacao).toMatchObject({ tipo: 'REGRA', codigo: 'LOCAL_INADEQUADO' });
    });
  });

  describe('data e hora (422)', () => {
    it('aceita até o limite da tolerância de relógio', () => {
      const noLimite = new Date(agora.getTime() + TOLERANCIA_RELOGIO_MS);
      expect(validarMovimentacaoInterna(entrada({ dataHora: noLimite }))).toBeNull();
    });

    it('recusa data no futuro além da tolerância', () => {
      const futuro = new Date(agora.getTime() + TOLERANCIA_RELOGIO_MS + 1000);
      expect(validarMovimentacaoInterna(entrada({ dataHora: futuro }))).toMatchObject({
        tipo: 'REGRA',
        codigo: 'DATA_NO_FUTURO',
      });
    });

    it('recusa data anterior à última movimentação', () => {
      const ultima = new Date('2026-11-02T11:00:00Z');
      const anterior = new Date('2026-11-02T10:59:59Z');
      expect(validarMovimentacaoInterna(entrada({ dataHora: anterior, dataUltimaMovimentacao: ultima }))).toMatchObject(
        {
          tipo: 'REGRA',
          codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
        },
      );
    });

    it('aceita data igual à última movimentação', () => {
      const ultima = new Date('2026-11-02T11:00:00Z');
      expect(validarMovimentacaoInterna(entrada({ dataHora: ultima, dataUltimaMovimentacao: ultima }))).toBeNull();
    });
  });
});
