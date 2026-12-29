import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { expect, it } from 'vitest';
import { erroNegocio } from './erro-negocio';

it.each([
  [404, NotFoundException, 'Not Found'],
  [409, ConflictException, 'Conflict'],
  [422, UnprocessableEntityException, 'Unprocessable Entity'],
] as const)('%i usa a classe do Nest e mantém o corpo', (status, classe, error) => {
  const erro = erroNegocio(status, 'CODIGO', 'Mensagem.');
  expect(erro).toBeInstanceOf(classe);
  expect(erro.getStatus()).toBe(status);
  expect(erro.getResponse()).toEqual({ statusCode: status, error, message: 'Mensagem.', codigo: 'CODIGO' });
});
