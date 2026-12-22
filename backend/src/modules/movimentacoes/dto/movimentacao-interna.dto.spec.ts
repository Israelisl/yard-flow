import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { MovimentacaoInternaDto } from './movimentacao-interna.dto';

const minimo = { cacambaId: 1, localDestinoId: 2 };
const validar = (corpo: unknown) => validarDto(MovimentacaoInternaDto, corpo);

describe('MovimentacaoInternaDto', () => {
  it('aceita só cacambaId e localDestinoId; o resto é opcional', async () => {
    const { dto, erros } = await validar(minimo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(minimo);
    expect(dto?.motorista).toBeUndefined();
    expect(dto?.dataHora).toBeUndefined();
    expect(dto?.observacao).toBeUndefined();
  });

  it('aceita todos os campos preenchidos', async () => {
    const corpo = {
      ...minimo,
      motorista: 'José da Silva',
      dataHora: '2026-11-02T08:30:00-03:00',
      observacao: 'Remanejada para a baia lateral',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  it('trata null como não informado nos campos opcionais', async () => {
    const { dto, erros } = await validar({
      ...minimo,
      motorista: null,
      dataHora: null,
      observacao: null,
    });
    expect(erros).toEqual([]);
    expect(dto?.motorista ?? undefined).toBeUndefined();
    expect(dto?.dataHora ?? undefined).toBeUndefined();
    expect(dto?.observacao ?? undefined).toBeUndefined();
  });

  describe('ids obrigatórios', () => {
    it.each(['cacambaId', 'localDestinoId'])('exige %s', async (campo) => {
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
      expect(erros.join(' ')).toContain('cacambaId');
    });

    it.each([
      ['texto', '2'],
      ['zero', 0],
      ['negativo', -3],
      ['decimal', 2.5],
      ['nulo', null],
    ])('recusa localDestinoId %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, localDestinoId: valor });
      expect(erros.join(' ')).toContain('localDestinoId');
    });

    it('aceita materialId inteiro válido ou omitido/nulo', async () => {
      expect((await validar({ ...minimo, materialId: 3 })).erros).toEqual([]);
      expect((await validar({ ...minimo, materialId: null })).erros).toEqual([]);
    });

    it.each([
      ['texto', '1'],
      ['zero', 0],
      ['negativo', -1],
      ['decimal', 1.5],
    ])('recusa materialId %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, materialId: valor });
      expect(erros.join(' ')).toContain('materialId');
    });
  });

  describe('campos que o cliente não pode mandar (anti mass-assignment)', () => {
    it.each([
      ['usuarioId', 99],
      ['statusCarga', 'VAZIA'],
      ['bloqueada', false],
      ['pesoBrutoKg', 5000],
      ['taraKg', 2400],
      ['localOrigemId', 1],
      ['tipoOperacao', 'MOVIMENTACAO_INTERNA'],
    ])('recusa %s', async (campo, valor) => {
      const { erros } = await validar({ ...minimo, [campo]: valor });
      expect(erros).toContain(`property ${campo} should not exist`);
    });
  });

  describe('motorista e observação', () => {
    it('tiram espaços das pontas', async () => {
      const { dto } = await validar({
        ...minimo,
        motorista: '  José  ',
        observacao: '  ok  ',
      });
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
  });

  describe('dataHora', () => {
    it('aceita ISO 8601 com fuso Z ou offset', async () => {
      expect((await validar({ ...minimo, dataHora: '2026-11-02T11:30:00Z' })).erros).toEqual([]);
      expect((await validar({ ...minimo, dataHora: '2026-11-02T08:30:00-03:00' })).erros).toEqual([]);
    });

    it.each([
      ['sem fuso', '2026-11-02T08:30:00'],
      ['só data', '2026-11-02'],
      ['texto inválido', 'amanhã'],
    ])('recusa dataHora %s', async (_nome, dataHora) => {
      const { erros } = await validar({ ...minimo, dataHora });
      expect(erros.join(' ')).toContain('dataHora');
    });
  });
});
