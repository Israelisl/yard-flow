import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { EstornoDto } from './estorno.dto';

const validar = (corpo: unknown) => validarDto(EstornoDto, corpo);

describe('EstornoDto', () => {
  it('aceita justificativa válida com e sem observação', async () => {
    const r1 = await validar({ justificativa: '  Erro de lançamento  ' });
    expect(r1.erros).toEqual([]);
    expect(r1.dto).toMatchObject({ justificativa: 'Erro de lançamento' });

    const r2 = await validar({ justificativa: 'Erro operacional', observacao: '  Aprovado pelo gestor  ' });
    expect(r2.erros).toEqual([]);
    expect(r2.dto).toMatchObject({ justificativa: 'Erro operacional', observacao: 'Aprovado pelo gestor' });
  });

  it.each([
    ['ausente', {}],
    ['nula', { justificativa: null }],
    ['vazia', { justificativa: '' }],
    ['só espaços', { justificativa: '     ' }],
    ['curta demais (<5)', { justificativa: 'erro' }],
    ['longa demais (>1000)', { justificativa: 'a'.repeat(1001) }],
    ['não texto', { justificativa: 12345 }],
  ])('recusa justificativa %s', async (_nome, corpo) => {
    const { erros } = await validar(corpo);
    expect(erros.join(' ')).toContain('justificativa');
  });

  it('recusa observacao acima de 1000 caracteres', async () => {
    const { erros } = await validar({ justificativa: 'Erro operacional', observacao: 'a'.repeat(1001) });
    expect(erros.join(' ')).toContain('observacao');
  });

  it.each([
    ['usuarioId', 99],
    ['cacambaId', 1],
    ['estornaMovimentacaoId', '0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55'],
    ['tipoOperacao', 'ESTORNO'],
  ])('recusa campo não permitido %s (anti mass-assignment)', async (campo, valor) => {
    const { erros } = await validar({ justificativa: 'Erro operacional', [campo]: valor });
    expect(erros).toContain(`property ${campo} should not exist`);
  });
});
