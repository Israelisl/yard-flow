import { BadRequestException, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Request } from 'express';
import type { Transacao } from '../db/tenant-db.service';
import { erroNegocio } from './cadastro/erro-negocio';

export const CABECALHO_IDEMPOTENCIA = {
  name: 'Idempotency-Key',
  required: false,
  description:
    'Nos POST de lançamento: 8 a 64 letras, números, _ ou -. Repetir o envio com a mesma chave devolve o primeiro ' +
    'resultado em vez de gravar de novo.',
};

/** Cabeçalho opcional; presente, precisa ser válido, para um erro do cliente não passar por envio sem proteção. */
export const ChaveIdempotencia = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  const valor = ctx.switchToHttp().getRequest<Request>().headers['idempotency-key'];
  if (valor === undefined) return undefined;
  if (typeof valor !== 'string' || !/^[\w-]{8,64}$/.test(valor)) {
    throw new BadRequestException('Idempotency-Key deve ter de 8 a 64 letras, números, _ ou -.');
  }
  return valor;
});

/** O segundo envio simultâneo espera o primeiro terminar e então encontra o que ele gravou. */
export async function travarChave(tx: Transacao, chave: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`idempotencia:${chave}`}, 0))`);
}

export const chaveReutilizada = () =>
  erroNegocio(409, 'CHAVE_IDEMPOTENCIA_REUTILIZADA', 'Esta Idempotency-Key já foi usada em um envio diferente.');
