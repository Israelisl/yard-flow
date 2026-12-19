import { HttpException } from '@nestjs/common';

const ROTULO = { 404: 'Not Found', 409: 'Conflict', 422: 'Unprocessable Entity' } as const;

export function erroNegocio(statusCode: keyof typeof ROTULO, codigo: string, message: string) {
  return new HttpException({ statusCode, error: ROTULO[statusCode], message, codigo }, statusCode);
}
