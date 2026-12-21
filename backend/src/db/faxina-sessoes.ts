import type { Pool } from 'pg';

export interface ResultadoFaxinaSessoes {
  removidas: number;
  lotes: number;
}

/**
 * Remove em lotes sessões revogadas ou expiradas há mais de `diasRetencao` dias.
 * Deve rodar exclusivamente com a role `yard_flow_manutencao` (NOBYPASSRLS + policy própria),
 * sem tocar na tabela `auditoria`.
 */
export async function limparSessoesAntigas(
  poolManutencao: Pick<Pool, 'query'>,
  opcoes: { diasRetencao?: number; tamanhoLote?: number } = {},
): Promise<ResultadoFaxinaSessoes> {
  const diasRetencao = Math.max(opcoes.diasRetencao ?? 30, 30);
  const tamanhoLote = Math.min(Math.max(opcoes.tamanhoLote ?? 500, 1), 5000);

  let removidas = 0;
  let lotes = 0;

  while (true) {
    const res = await poolManutencao.query(
      `
      DELETE FROM "public"."sessoes"
      WHERE "id" IN (
        SELECT "id"
        FROM "public"."sessoes"
        WHERE ("revogada_em" IS NOT NULL AND "revogada_em" < now() - ($1::int * interval '1 day'))
           OR ("expira_em" < now() - ($1::int * interval '1 day'))
        LIMIT $2
      )
      `,
      [diasRetencao, tamanhoLote],
    );

    const apagadas = res.rowCount ?? 0;
    if (apagadas === 0) break;
    removidas += apagadas;
    lotes += 1;
  }

  return { removidas, lotes };
}
