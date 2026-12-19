import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { SaidaVaziaDto } from './saida-vazia.dto';

const minimo = { cacambaId: 1, subcontratadaId: 2, materialId: 3 };

const validar = (corpo: unknown) => validarDto(SaidaVaziaDto, corpo);

describe('SaidaVaziaDto', () => {
  it('aceita só os três ids; o resto é opcional', async () => {
    const { dto, erros } = await validar(minimo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(minimo);
    expect(dto?.motorista).toBeUndefined();
    expect(dto?.taraKg).toBeUndefined();
    expect(dto?.dataHora).toBeUndefined();
  });

  it('aceita todos os campos preenchidos', async () => {
    const corpo = {
      ...minimo,
      motorista: 'José da Silva',
      taraKg: 2430.5,
      dataHora: '2026-11-02T08:30:00-03:00',
      observacao: 'Saiu pelo portão 2',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  it('trata null como "não informado" nos campos opcionais', async () => {
    const { dto, erros } = await validar({
      ...minimo,
      motorista: null,
      taraKg: null,
      dataHora: null,
      observacao: null,
    });
    expect(erros).toEqual([]);
    expect(dto?.motorista ?? undefined).toBeUndefined();
    expect(dto?.taraKg ?? undefined).toBeUndefined();
    expect(dto?.dataHora ?? undefined).toBeUndefined();
    expect(dto?.observacao ?? undefined).toBeUndefined();
  });

  describe('ids obrigatórios', () => {
    it.each(['cacambaId', 'subcontratadaId', 'materialId'])('exige %s', async (campo) => {
      const { [campo]: _removido, ...corpo } = minimo as Record<string, number>;
      const { erros } = await validar(corpo);
      expect(erros.join(' ')).toContain(campo);
    });

    it.each([
      ['texto', '1'],
      ['zero', 0],
      ['negativo', -1],
      ['decimal', 1.5],
      ['maior que o limite do banco', 2147483648],
      ['nulo', null],
    ])('recusa cacambaId %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, cacambaId: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain('cacambaId');
    });
  });

  describe('campos que o cliente não pode mandar', () => {
    it.each([
      ['usuarioId', 99],
      ['statusCarga', 'VAZIA'],
      ['tipoOperacao', 'RETORNO_CHEIA'],
      ['pesoLiquidoKg', 1000],
      ['id', 'abc'],
    ])('recusa %s', async (campo, valor) => {
      const { erros } = await validar({ ...minimo, [campo]: valor });
      expect(erros).toContain(`property ${campo} should not exist`);
    });
  });

  describe('motorista e observação', () => {
    it('tiram os espaços das pontas', async () => {
      const { dto } = await validar({ ...minimo, motorista: '  José  ', observacao: '  ok  ' });
      expect(dto?.motorista).toBe('José');
      expect(dto?.observacao).toBe('ok');
    });

    it('tratam texto só com espaços como não informado', async () => {
      const { dto, erros } = await validar({ ...minimo, motorista: '   ', observacao: '   ' });
      expect(erros).toEqual([]);
      expect(dto?.motorista).toBeUndefined();
      expect(dto?.observacao).toBeUndefined();
    });

    it('limitam o tamanho', async () => {
      expect((await validar({ ...minimo, motorista: 'a'.repeat(100) })).erros).toEqual([]);
      expect((await validar({ ...minimo, motorista: 'a'.repeat(101) })).erros.join()).toContain('motorista');
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1000) })).erros).toEqual([]);
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1001) })).erros.join()).toContain('observacao');
    });

    it('recusam o que não é texto', async () => {
      expect((await validar({ ...minimo, motorista: 123 })).erros.join()).toContain('motorista');
      expect((await validar({ ...minimo, observacao: { a: 1 } })).erros.join()).toContain('observacao');
    });
  });

  describe('taraKg', () => {
    it.each([0.01, 1, 2430, 2430.55, 100000])('aceita %s', async (taraKg) => {
      expect((await validar({ ...minimo, taraKg })).erros).toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negativa', -5],
      ['com 3 casas decimais', 2430.123],
      ['acima do limite', 100000.01],
      ['em texto', '2430'],
    ])('recusa tara %s', async (_nome, taraKg) => {
      const { erros } = await validar({ ...minimo, taraKg });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain('taraKg');
    });
  });

  describe('dataHora', () => {
    it.each(['2026-11-02T11:30:00Z', '2026-11-02T08:30:00-03:00', '2026-11-02T08:30:00.123-03:00'])(
      'aceita %s',
      async (dataHora) => {
        expect((await validar({ ...minimo, dataHora })).erros).toEqual([]);
      },
    );

    it.each([
      ['sem fuso horário', '2026-11-02T08:30:00'],
      ['só a data', '2026-11-02'],
      ['dia que não existe', '2026-02-30T10:00:00Z'],
      ['mês inválido', '2026-13-01T10:00:00Z'],
      ['texto qualquer', 'ontem à tarde'],
      ['número', 1793635574317],
    ])('recusa data %s', async (_nome, dataHora) => {
      const { erros } = await validar({ ...minimo, dataHora });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain('dataHora');
    });
  });
});
