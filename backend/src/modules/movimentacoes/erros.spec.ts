import { describe, expect, it } from 'vitest';
import { excecaoDaViolacao, naoEncontrado, referenciaInvalida } from './erros';

describe('erros da movimentação', () => {
  it('violação de ESTADO vira 409 com o código', () => {
    const e = excecaoDaViolacao({ codigo: 'CACAMBA_NAO_ESTA_VAZIA', tipo: 'ESTADO', mensagem: 'não está vazia' });
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'não está vazia',
      codigo: 'CACAMBA_NAO_ESTA_VAZIA',
    });
  });

  it('violação de REGRA vira 422 com o código', () => {
    const e = excecaoDaViolacao({ codigo: 'MATERIAL_INATIVO', tipo: 'REGRA', mensagem: 'inativo' });
    expect(e.getStatus()).toBe(422);
    expect(e.getResponse()).toEqual({
      statusCode: 422,
      error: 'Unprocessable Entity',
      message: 'inativo',
      codigo: 'MATERIAL_INATIVO',
    });
  });

  it('caçamba inexistente vira 404 com o código', () => {
    const e = naoEncontrado('CACAMBA_NAO_ENCONTRADA', 'Caçamba 9 não encontrada');
    expect(e.getStatus()).toBe(404);
    expect(e.getResponse()).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Caçamba 9 não encontrada',
      codigo: 'CACAMBA_NAO_ENCONTRADA',
    });
  });

  it('id inexistente no corpo vira 422 com o código', () => {
    const e = referenciaInvalida('MATERIAL_NAO_ENCONTRADO', 'Material 9 não encontrado');
    expect(e.getStatus()).toBe(422);
    expect(e.getResponse()).toEqual({
      statusCode: 422,
      error: 'Unprocessable Entity',
      message: 'Material 9 não encontrado',
      codigo: 'MATERIAL_NAO_ENCONTRADO',
    });
  });
});
