import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { RetornoCheiaDto } from './retorno-cheia.dto';

const minimo = { cacambaId: 1, pesoBrutoKg: 12430, numeroNf: '12345', pesoNfKg: 10000 };

const validar = (corpo: unknown) => validarDto(RetornoCheiaDto, corpo);

describe('RetornoCheiaDto', () => {
  it('aceita só a caçamba, o peso bruto e a NF (número e peso); o resto é opcional', async () => {
    const { dto, erros } = await validar(minimo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(minimo);
    for (const campo of [
      'taraKg',
      'materialId',
      'localDestinoId',
      'justificativa',
      'motorista',
      'dataHora',
      'observacao',
    ]) {
      expect((dto as unknown as Record<string, unknown>)[campo]).toBeUndefined();
    }
  });

  it('aceita todos os campos preenchidos', async () => {
    const corpo = {
      ...minimo,
      taraKg: 2430.5,
      materialId: 3,
      localDestinoId: 4,
      justificativa: 'NF da subcontratada com peso errado',
      motorista: 'José da Silva',
      dataHora: '2026-11-02T08:30:00-03:00',
      observacao: 'Chegou pelo portão 2',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  describe('campos obrigatórios', () => {
    it.each(['cacambaId', 'pesoBrutoKg', 'numeroNf', 'pesoNfKg'])('exige %s', async (campo) => {
      const { [campo]: _removido, ...corpo } = minimo as Record<string, unknown>;
      const { erros } = await validar(corpo);
      expect(erros.join(' ')).toContain(campo);
    });

    it('não aceita o corpo vazio', async () => {
      const { erros } = await validar({});
      expect(erros.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('campos que o cliente não pode mandar', () => {
    it.each([
      ['usuarioId', 99],
      ['tipoOperacao', 'RETORNO_CHEIA'],
      ['statusCarga', 'CHEIA_P_VENDA'],
      ['bloqueada', true],
      ['pesoLiquidoKg', 10000],
      ['divergenciaPercentual', 0],
      ['subcontratadaId', 2],
      ['localOrigemId', 1],
      ['id', 'abc'],
    ])('recusa %s', async (campo, valor) => {
      const { erros } = await validar({ ...minimo, [campo]: valor });
      expect(erros).toContain(`property ${campo} should not exist`);
    });
  });

  it('trata null como "não informado" nos campos opcionais', async () => {
    const { dto, erros } = await validar({
      ...minimo,
      taraKg: null,
      materialId: null,
      localDestinoId: null,
      justificativa: null,
      motorista: null,
      dataHora: null,
      observacao: null,
    });
    expect(erros).toEqual([]);
    for (const campo of [
      'taraKg',
      'materialId',
      'localDestinoId',
      'justificativa',
      'motorista',
      'dataHora',
      'observacao',
    ]) {
      expect((dto as unknown as Record<string, unknown>)[campo] ?? undefined).toBeUndefined();
    }
  });

  describe.each(['cacambaId', 'materialId', 'localDestinoId'])('id %s', (campo) => {
    it.each([1, 2, 2147483647])('aceita %s', async (valor) => {
      expect((await validar({ ...minimo, [campo]: valor })).erros).toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negativo', -1],
      ['decimal', 1.5],
      ['texto', '3'],
      ['maior que o limite do banco', 2147483648],
    ])('recusa %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, [campo]: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain(campo);
    });
  });

  describe.each(['pesoBrutoKg', 'pesoNfKg', 'taraKg'])('peso %s', (campo) => {
    it.each([0.01, 1, 2430.55, 12430, 100000])('aceita %s', async (valor) => {
      expect((await validar({ ...minimo, [campo]: valor })).erros).toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negativo', -5],
      ['com 3 casas decimais', 2430.123],
      ['acima do limite', 100000.01],
      ['em texto', '2430'],
      ['infinito', Infinity],
      ['não numérico', NaN],
      ['booleano', true],
    ])('recusa peso %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, [campo]: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain(campo);
    });
  });

  describe('numeroNf', () => {
    it('tira os espaços das pontas', async () => {
      const { dto } = await validar({ ...minimo, numeroNf: '  12345/1  ' });
      expect(dto?.numeroNf).toBe('12345/1');
    });

    it.each([
      ['ausente', undefined],
      ['vazio', ''],
      ['só espaços', '   '],
    ])('recusa NF %s, dizendo que é obrigatória', async (_nome, numeroNf) => {
      const { erros } = await validar({ ...minimo, numeroNf });
      expect(erros).toEqual(['numeroNf é obrigatório e deve ter de 1 a 50 caracteres']);
    });

    it('limita o tamanho a 50 caracteres', async () => {
      expect((await validar({ ...minimo, numeroNf: 'a'.repeat(50) })).erros).toEqual([]);
      expect((await validar({ ...minimo, numeroNf: 'a'.repeat(51) })).erros.join()).toContain('numeroNf');
    });

    it('recusa o que não é texto', async () => {
      expect((await validar({ ...minimo, numeroNf: 12345 })).erros.join()).toContain('numeroNf');
    });
  });

  describe('justificativa, motorista e observação', () => {
    it('tiram os espaços das pontas', async () => {
      const { dto } = await validar({
        ...minimo,
        justificativa: '  NF errada  ',
        motorista: '  José  ',
        observacao: '  ok  ',
      });
      expect(dto?.justificativa).toBe('NF errada');
      expect(dto?.motorista).toBe('José');
      expect(dto?.observacao).toBe('ok');
    });

    it('tratam texto só com espaços como não informado', async () => {
      const { dto, erros } = await validar({ ...minimo, justificativa: '   ', motorista: '   ', observacao: '   ' });
      expect(erros).toEqual([]);
      expect(dto?.justificativa).toBeUndefined();
      expect(dto?.motorista).toBeUndefined();
      expect(dto?.observacao).toBeUndefined();
    });

    it('limitam o tamanho', async () => {
      expect((await validar({ ...minimo, motorista: 'a'.repeat(100) })).erros).toEqual([]);
      expect((await validar({ ...minimo, motorista: 'a'.repeat(101) })).erros.join()).toContain('motorista');
      expect((await validar({ ...minimo, justificativa: 'a'.repeat(1000) })).erros).toEqual([]);
      expect((await validar({ ...minimo, justificativa: 'a'.repeat(1001) })).erros.join()).toContain('justificativa');
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1000) })).erros).toEqual([]);
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1001) })).erros.join()).toContain('observacao');
    });

    it('recusam o que não é texto', async () => {
      expect((await validar({ ...minimo, justificativa: 123 })).erros.join()).toContain('justificativa');
      expect((await validar({ ...minimo, motorista: 123 })).erros.join()).toContain('motorista');
      expect((await validar({ ...minimo, observacao: { a: 1 } })).erros.join()).toContain('observacao');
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
