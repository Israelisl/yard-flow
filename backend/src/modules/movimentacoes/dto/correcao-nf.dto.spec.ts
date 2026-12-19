import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { CorrecaoNfDto } from './correcao-nf.dto';

const minimo = { cacambaId: 1, pesoNfKg: 10800 };
const CAMPOS_OPCIONAIS = ['numeroNf', 'pesoNfKg', 'justificativa', 'dataHora', 'observacao'];

const validar = (corpo: unknown) => validarDto(CorrecaoNfDto, corpo);
const campo = (dto: CorrecaoNfDto | null, nome: string) => (dto as unknown as Record<string, unknown>)[nome];

describe('CorrecaoNfDto', () => {
  it('aceita só a caçamba e o peso da NF; o resto é opcional', async () => {
    const { dto, erros } = await validar(minimo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(minimo);
    for (const nome of ['numeroNf', 'justificativa', 'dataHora', 'observacao']) {
      expect(campo(dto, nome)).toBeUndefined();
    }
  });

  it('aceita corrigir só o número da NF', async () => {
    const { dto, erros } = await validar({ cacambaId: 1, numeroNf: 'NF-1002' });
    expect(erros).toEqual([]);
    expect(dto).toMatchObject({ cacambaId: 1, numeroNf: 'NF-1002' });
    expect(campo(dto, 'pesoNfKg')).toBeUndefined();
  });

  it('aceita todos os campos preenchidos', async () => {
    const corpo = {
      cacambaId: 1,
      numeroNf: 'NF-1002',
      pesoNfKg: 10800.5,
      justificativa: 'Subcontratada reemitiu a NF',
      dataHora: '2026-11-02T08:30:00-03:00',
      observacao: 'Conferido por telefone',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  it('não exige número nem peso: que algo mude é uma regra de negócio (422), não de formato', async () => {
    const { dto, erros } = await validar({ cacambaId: 1 });
    expect(erros).toEqual([]);
    expect(dto).toMatchObject({ cacambaId: 1 });
  });

  describe('campos obrigatórios', () => {
    it('exige cacambaId', async () => {
      const { erros } = await validar({ pesoNfKg: 10800 });
      expect(erros.join(' ')).toContain('cacambaId');
    });

    it('não aceita o corpo vazio', async () => {
      const { erros } = await validar({});
      expect(erros.join(' ')).toContain('cacambaId');
    });
  });

  describe('campos que o cliente não pode mandar', () => {
    it.each([
      ['usuarioId', 99],
      ['tipoOperacao', 'CORRECAO_NF'],
      ['bloqueada', false],
      ['statusCarga', 'CHEIA_P_VENDA'],
      ['pesoBrutoKg', 13430], // a correção não pesa de novo
      ['taraKg', 2430],
      ['pesoLiquidoKg', 11000],
      ['divergenciaPercentual', 0],
      ['localDestinoId', 3],
      ['materialId', 1],
      ['motorista', 'José'],
      ['id', 'abc'],
    ])('recusa %s', async (nome, valor) => {
      const { erros } = await validar({ ...minimo, [nome]: valor });
      expect(erros).toContain(`property ${nome} should not exist`);
    });
  });

  it('trata null como "não informado" nos campos opcionais', async () => {
    // o service precisa usar `== null` / `??` para esses campos
    const { dto, erros } = await validar({
      cacambaId: 1,
      numeroNf: null,
      pesoNfKg: null,
      justificativa: null,
      dataHora: null,
      observacao: null,
    });
    expect(erros).toEqual([]);
    for (const nome of CAMPOS_OPCIONAIS) {
      expect(campo(dto, nome) ?? undefined).toBeUndefined();
    }
  });

  describe('cacambaId', () => {
    it.each([1, 2, 2147483647])('aceita %s', async (valor) => {
      expect((await validar({ ...minimo, cacambaId: valor })).erros).toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negativo', -1],
      ['decimal', 1.5],
      ['texto', '3'],
      ['maior que o limite do banco', 2147483648],
    ])('recusa %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, cacambaId: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain('cacambaId');
    });
  });

  describe('pesoNfKg', () => {
    it.each([0.01, 1, 10800.55, 12430, 100000])('aceita %s', async (valor) => {
      expect((await validar({ ...minimo, pesoNfKg: valor })).erros).toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negativo', -5],
      ['com 3 casas decimais', 10800.123],
      ['acima do limite', 100000.01],
      ['em texto', '10800'],
      ['infinito', Infinity],
      ['não numérico', NaN],
      ['booleano', true],
    ])('recusa peso %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, pesoNfKg: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain('pesoNfKg');
    });
  });

  describe('numeroNf', () => {
    it('tira os espaços das pontas', async () => {
      const { dto } = await validar({ cacambaId: 1, numeroNf: '  12345/1  ' });
      expect(dto?.numeroNf).toBe('12345/1');
    });

    it.each([
      ['vazio', ''],
      ['só espaços', '   '],
    ])('texto %s vale como não informado, sem erro', async (_nome, numeroNf) => {
      const { dto, erros } = await validar({ ...minimo, numeroNf });
      expect(erros).toEqual([]);
      expect(dto?.numeroNf).toBeUndefined();
    });

    it('limita o tamanho a 50 caracteres', async () => {
      expect((await validar({ ...minimo, numeroNf: 'a'.repeat(50) })).erros).toEqual([]);
      expect((await validar({ ...minimo, numeroNf: 'a'.repeat(51) })).erros).toEqual([
        'numeroNf deve ter de 1 a 50 caracteres',
      ]);
    });

    it('recusa o que não é texto', async () => {
      expect((await validar({ ...minimo, numeroNf: 12345 })).erros).toEqual(['numeroNf deve ter de 1 a 50 caracteres']);
    });
  });

  describe('justificativa e observação', () => {
    it('tiram os espaços das pontas', async () => {
      const { dto } = await validar({ ...minimo, justificativa: '  NF reemitida  ', observacao: '  ok  ' });
      expect(dto?.justificativa).toBe('NF reemitida');
      expect(dto?.observacao).toBe('ok');
    });

    it('tratam texto só com espaços como não informado', async () => {
      const { dto, erros } = await validar({ ...minimo, justificativa: '   ', observacao: '   ' });
      expect(erros).toEqual([]);
      expect(dto?.justificativa).toBeUndefined();
      expect(dto?.observacao).toBeUndefined();
    });

    it('limitam o tamanho', async () => {
      expect((await validar({ ...minimo, justificativa: 'a'.repeat(1000) })).erros).toEqual([]);
      expect((await validar({ ...minimo, justificativa: 'a'.repeat(1001) })).erros.join()).toContain('justificativa');
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1000) })).erros).toEqual([]);
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1001) })).erros.join()).toContain('observacao');
    });

    it('recusam o que não é texto', async () => {
      expect((await validar({ ...minimo, justificativa: 123 })).erros.join()).toContain('justificativa');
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
      ['espaço no lugar do T', '2026-11-02 08:30:00Z'],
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
