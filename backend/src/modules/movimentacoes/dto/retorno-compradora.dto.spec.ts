import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { RetornoCompradoraDto } from './retorno-compradora.dto';

const minimo = { cacambaId: 1 };
const CAMPOS_OPCIONAIS = ['cacambaSubstituidaId', 'localDestinoId', 'motorista', 'dataHora', 'observacao'];
const JUNTOS = 'informe cacambaSubstituidaId (troca de fixas) ou localDestinoId (volta para as vazias), não os dois';

const validar = (corpo: unknown) => validarDto(RetornoCompradoraDto, corpo);
const campo = (dto: RetornoCompradoraDto | null, nome: string) => (dto as unknown as Record<string, unknown>)[nome];

describe('RetornoCompradoraDto', () => {
  it('aceita só a caçamba; o resto é opcional', async () => {
    const { dto, erros } = await validar(minimo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(minimo);
    for (const nome of CAMPOS_OPCIONAIS) expect(campo(dto, nome)).toBeUndefined();
  });

  it('aceita a volta para as vazias com todos os campos', async () => {
    const corpo = {
      ...minimo,
      localDestinoId: 4,
      motorista: 'José da Silva',
      dataHora: '2026-11-05T08:30:00-03:00',
      observacao: 'Chegou lavada',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  it('aceita a troca de fixas com todos os campos', async () => {
    const corpo = {
      ...minimo,
      cacambaSubstituidaId: 7,
      motorista: 'José',
      dataHora: '2026-11-05T11:30:00Z',
      observacao: 'ok',
    };
    const { dto, erros } = await validar(corpo);
    expect(erros).toEqual([]);
    expect(dto).toMatchObject(corpo);
  });

  describe('troca de fixas ou volta para as vazias, nunca as duas', () => {
    it('recusa a caçamba substituída junto com o local de destino', async () => {
      expect((await validar({ ...minimo, cacambaSubstituidaId: 7, localDestinoId: 4 })).erros).toEqual([JUNTOS]);
    });

    it.each([
      ['substituída nula com local', { cacambaSubstituidaId: null, localDestinoId: 4 }],
      ['local nulo com substituída', { cacambaSubstituidaId: 7, localDestinoId: null }],
      ['os dois nulos', { cacambaSubstituidaId: null, localDestinoId: null }],
    ])('null vale como não informado (%s)', async (_nome, extra) => {
      expect((await validar({ ...minimo, ...extra })).erros).toEqual([]);
    });
  });

  describe('campos obrigatórios', () => {
    it('exige cacambaId', async () => {
      const { erros } = await validar({ localDestinoId: 4 });
      expect(erros.join(' ')).toContain('cacambaId');
    });

    it('não aceita o corpo vazio', async () => {
      expect((await validar({})).erros.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('campos que o cliente não pode mandar: sem pesagem, sem material, sem NF', () => {
    it.each([
      ['usuarioId', 99],
      ['tipoOperacao', 'RETORNO_COMPRADORA'],
      ['statusCarga', 'VAZIA'],
      ['perfilUso', 'SOMENTE_FIXA'],
      ['materialId', 10],
      ['taraKg', 2400],
      ['pesoBrutoKg', 2400],
      ['pesoLiquidoKg', 0],
      ['numeroNf', '123'],
      ['pesoNfKg', 10],
      ['justificativa', 'qualquer'],
      ['subcontratadaId', 2],
      ['localOrigemId', 1],
      ['grupoTrocaId', '0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55'],
      ['id', 'abc'],
    ])('recusa %s', async (nome, valor) => {
      const { erros } = await validar({ ...minimo, [nome]: valor });
      expect(erros).toContain(`property ${nome} should not exist`);
    });
  });

  it('trata null como "não informado" nos campos opcionais', async () => {
    const { dto, erros } = await validar({
      ...minimo,
      cacambaSubstituidaId: null,
      localDestinoId: null,
      motorista: null,
      dataHora: null,
      observacao: null,
    });
    expect(erros).toEqual([]);
    for (const nome of CAMPOS_OPCIONAIS) expect(campo(dto, nome) ?? undefined).toBeUndefined();
  });

  describe.each(['cacambaId', 'cacambaSubstituidaId', 'localDestinoId'])('id %s', (nome) => {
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
      expect((await validar({ ...minimo, motorista: 'a'.repeat(101) })).erros).toEqual([
        'motorista deve ter no máximo 100 caracteres',
      ]);
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1000) })).erros).toEqual([]);
      expect((await validar({ ...minimo, observacao: 'a'.repeat(1001) })).erros).toEqual([
        'observacao deve ter no máximo 1000 caracteres',
      ]);
    });

    it('recusam o que não é texto', async () => {
      expect((await validar({ ...minimo, motorista: 123 })).erros.join()).toContain('motorista');
      expect((await validar({ ...minimo, observacao: { a: 1 } })).erros.join()).toContain('observacao');
    });
  });

  describe('dataHora', () => {
    it.each(['2026-11-05T11:30:00Z', '2026-11-05T08:30:00-03:00', '2026-11-05T08:30:00.123-03:00'])(
      'aceita %s',
      async (dataHora) => {
        expect((await validar({ ...minimo, dataHora })).erros).toEqual([]);
      },
    );

    it.each([
      ['sem fuso horário', '2026-11-05T08:30:00'],
      ['espaço no lugar do T', '2026-11-05 08:30:00Z'],
      ['só a data', '2026-11-05'],
      ['dia que não existe', '2026-02-30T10:00:00Z'],
      ['texto qualquer', 'ontem à tarde'],
      ['número', 1793635574317],
    ])('recusa data %s', async (_nome, dataHora) => {
      const { erros } = await validar({ ...minimo, dataHora });
      expect(erros.length).toBeGreaterThan(0);
      expect(erros.join(' ')).toContain('dataHora');
    });
  });
});
