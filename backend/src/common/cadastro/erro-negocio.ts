import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';

const ERROS = {
  404: { classe: NotFoundException, rotulo: 'Not Found' },
  409: { classe: ConflictException, rotulo: 'Conflict' },
  422: { classe: UnprocessableEntityException, rotulo: 'Unprocessable Entity' },
} as const;

export function erroNegocio(statusCode: keyof typeof ERROS, codigo: string, message: string) {
  const { classe, rotulo } = ERROS[statusCode];
  return new classe({ statusCode, error: rotulo, message, codigo });
}
