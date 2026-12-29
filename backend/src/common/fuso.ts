import { and, gte, lt, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

export const FUSO_OPERACAO = 'America/Sao_Paulo';

/** Dias inteiros (AAAA-MM-DD) no fuso da operação, incluindo o último. */
export function noPeriodo(coluna: AnyPgColumn, { de, ate }: { de?: string; ate?: string }) {
  return and(
    de ? gte(coluna, sql`${de}::date::timestamp at time zone ${FUSO_OPERACAO}`) : undefined,
    ate ? lt(coluna, sql`(${ate}::date + 1)::timestamp at time zone ${FUSO_OPERACAO}`) : undefined,
  );
}
