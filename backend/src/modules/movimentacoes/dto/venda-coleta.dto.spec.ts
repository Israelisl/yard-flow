import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { VendaColetaDto } from './venda-coleta.dto';

const minimo = { cacambaId: 1, materialId: 10, pesoBrutoKg: 12430 };
const CAMPOS_OPCIONAIS = ['taraKg', 'numeroNf', 'localDestinoId', 'motorista', 'dataHora', 'observacao'];

const validar = (corpo: unknown) => validarDto(VendaColetaDto, corpo);
const campo = (dto: VendaColetaDto | null, nome: string) => (dto as unknown as Record<string, unknown>)[nome];

describe('VendaColetaDto', () => {
  it('aceita só a caçamba, o material e o peso bruto; o resto é opcional', async () => {
    const { dto, erros } = await validar(minimo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(minimo);
    for (const nome of CAMPOS_OPCIONAIS) expect(campo(dto, nome)).toBeUndefined();
  });

  it('aceita todos os campos preenchidos', async () => {
    const corpo = {
      ...minimo,
      taraKg: 2430.5,
      numeroNf: '98765',
      localDestinoId: 4,
      motorista: 'José da Silva',
      dataHora: '2026-11-02T08:30:00-03:00',
      observacao: 'Óleo escorrido por 2 horas',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  describe('campos obrigatórios', () => {
    it.each(['cacambaId', 'materialId', 'pesoBrutoKg'])('exige %s', async (nome) => {
      const { [nome]: _removido, ...corpo } = minimo as Record<string, unknown>;
      const { erros } = await validar(corpo);
      expect(erros.join(' ')).toContain(nome);
    });

    it('não aceita o corpo vazio', async () => {
      const { erros } = await validar({});
      expect(erros.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('campos que o cliente não pode mandar', () => {
    it.each([
      ['usuarioId', 99],
      ['tipoOperacao', 'VENDA_COLETA'],
      ['statusCarga', 'COLETADA'],
      ['bloqueada', false],
      ['pesoLiquidoKg', 10000],
      ['pesoNfKg', 10000],
      ['divergenciaPercentual', 0],
      ['justificativa', 'qualquer'],
      ['subcontratadaId', 2],
      ['localOrigemId', 1],
      ['id', 'abc'],
    ])('recusa %s', async (nome, valor) => {
      const { erros } = await validar({ ...minimo, [nome]: valor });
      expect(erros).toContain(`property ${nome} should not exist`);
    });
  });

  it('trata null como "não informado" nos campos opcionais', async () => {
    const { dto, erros } = await validar({
      ...minimo,
      taraKg: null,
      numeroNf: null,
      localDestinoId: null,
      motorista: null,
      dataHora: null,
      observacao: null,
    });
    expect(erros).toEqual([]);
    for (const nome of CAMPOS_OPCIONAIS) expect(campo(dto, nome) ?? undefined).toBeUndefined();
  });

  describe.each(['cacambaId', 'materialId', 'localDestinoId'])('id %s', (nome) => {
    it.each([1, 2, 2147483647])('aceita %s', async (valor) => {
      expect((await validar({ ...minimo, [nome]: valor })).erros).toEqual([]);
    });

    it.each([
      ['zero', 0],
      ['negativo', -1],
      ['decimal', 1.5],
      ['texto', '3'],
      ['maior que o limite do banco', 2147483648],
    ])('recusa %s', async (_nome, valor) => {
      const { erros } = await validar({ ...minimo, [nome]: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain(nome);
    });
  });

  describe.each(['pesoBrutoKg', 'taraKg'])('peso %s', (nome) => {
    it.each([0.01, 1, 2430.55, 12430, 100000])('aceita %s', async (valor) => {
      expect((await validar({ ...minimo, [nome]: valor })).erros).toEqual([]);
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
      const { erros } = await validar({ ...minimo, [nome]: valor });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain(nome);
    });
  });

  describe('numeroNf', () => {
    it('tira os espaços das pontas', async () => {
      const { dto } = await validar({ ...minimo, numeroNf: '  98765/1  ' });
      expect(dto?.numeroNf).toBe('98765/1');
    });

    it.each([
      ['vazio', ''],
      ['só espaços', '   '],
    ])('texto %s vale como não informado (NF pendente), sem erro', async (_nome, numeroNf) => {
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
      expect((await validar({ ...minimo, numeroNf: 98765 })).erros).toEqual(['numeroNf deve ter de 1 a 50 caracteres']);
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
