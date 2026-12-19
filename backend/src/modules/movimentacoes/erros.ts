import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Violacao } from './regras/tipos';

export function excecaoDaViolacao(v: Violacao) {
  return v.tipo === 'ESTADO'
    ? new ConflictException({ statusCode: 409, error: 'Conflict', message: v.mensagem, codigo: v.codigo })
    : new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: v.mensagem,
        codigo: v.codigo,
      });
}

export function naoEncontrado(codigo: string, mensagem: string) {
  return new NotFoundException({ statusCode: 404, error: 'Not Found', message: mensagem, codigo });
}

export function referenciaInvalida(codigo: string, mensagem: string) {
  return new UnprocessableEntityException({
    statusCode: 422,
    error: 'Unprocessable Entity',
    message: mensagem,
    codigo,
  });
}
