import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { ListarMovimentacoesQuery } from './listar-movimentacoes.query';

const validar = (query: unknown) => validarDto(ListarMovimentacoesQuery, query, 'query');

describe('ListarMovimentacoesQuery', () => {
  it('aceita a consulta sem nenhum filtro', async () => {
    const { dto, erros } = await validar({});
    expect(erros).toEqual([]);
    expect(dto?.limite).toBeUndefined();
  });

  it('converte os números que chegam como texto na URL', async () => {
    const { dto, erros } = await validar({
      cacambaId: '5',
      subcontratadaId: '2',
      tipoOperacao: 'SAIDA_VAZIA',
      limite: '10',
      deslocamento: '20',
      nfPendente: 'false',
    });
    expect(erros).toEqual([]);
    expect(dto).toMatchObject({
      cacambaId: 5,
      subcontratadaId: 2,
      tipoOperacao: 'SAIDA_VAZIA',
      limite: 10,
      deslocamento: 20,
      nfPendente: false,
    });
  });

  it.each([
    ['cacambaId', 'abc'],
    ['cacambaId', '0'],
    ['cacambaId', '2147483648'],
    ['subcontratadaId', '-1'],
    ['tipoOperacao', 'INVENTADA'],
    ['nfPendente', 'talvez'],
    ['limite', '0'],
    ['limite', '201'],
    ['limite', '1.5'],
    ['limite', 'muitos'],
    ['deslocamento', '-1'],
    ['deslocamento', '1.5'],
    ['deslocamento', '1e30'],
  ])('recusa %s=%s', async (campo, valor) => {
    const { erros } = await validar({ [campo]: valor });
    expect(erros.length).toBeGreaterThan(0);
    expect(erros.join(' ')).toContain(campo);
  });

  it('aceita os limites extremos', async () => {
    expect((await validar({ limite: '1', deslocamento: '0' })).erros).toEqual([]);
    expect((await validar({ limite: '200' })).erros).toEqual([]);
  });

  it('recusa filtro que não existe', async () => {
    const { erros } = await validar({ usuarioId: '1' });
    expect(erros).toContain('property usuarioId should not exist');
  });
});
