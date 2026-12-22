import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { CriarProgramacaoDto } from './criar-programacao.dto';

const minimo = { cacambaId: 1, compradoraId: 2, dataPrevista: '2026-12-20' };
const validar = (corpo: unknown) => validarDto(CriarProgramacaoDto, corpo);

describe('CriarProgramacaoDto', () => {
  it('aceita dados mínimos e observação opcional', async () => {
    const r = await validar({ ...minimo, observacao: '  Retirar pela manhã  ' });
    expect(r.erros).toEqual([]);
    expect(r.dto).toMatchObject({ ...minimo, observacao: 'Retirar pela manhã' });
  });

  it.each(['20/12/2026', '2026-12-20T10:00:00Z', 'amanha', '', '2026-02-31', '2026-13-01'])(
    'recusa dataPrevista inválida: %s',
    async (dataPrevista) => {
      const { erros } = await validar({ ...minimo, dataPrevista });
      expect(erros.join(' ')).toContain('dataPrevista');
    },
  );

  it.each([
    ['status', 'CONCLUIDA'],
    ['criadoPorId', 99],
    ['usuarioId', 99],
  ])('recusa campo não permitido %s (anti mass-assignment)', async (campo, valor) => {
    const { erros } = await validar({ ...minimo, [campo]: valor });
    expect(erros).toContain(`property ${campo} should not exist`);
  });
});
