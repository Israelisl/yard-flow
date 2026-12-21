import { desc, eq } from 'drizzle-orm';
import type { Database } from './db.types';
import { auditoria, empresas, suporteRegistros } from './schema';

export type PrioridadeSuporteDono = 'BAIXA' | 'NORMAL' | 'URGENTE';

/**
 * Leitura de chamados e feedbacks pelo dono da plataforma, sem acessar tabelas de negócio
 * (caçambas, movimentações, parceiros ou motoristas).
 */
export async function listarRegistrosSuporteDono(db: Database, tipo?: 'SUPORTE' | 'FEEDBACK') {
  return db
    .select({
      id: suporteRegistros.id,
      tenantId: suporteRegistros.tenantId,
      empresaCodigo: empresas.codigo,
      tipo: suporteRegistros.tipo,
      prioridade: suporteRegistros.prioridade,
      status: suporteRegistros.status,
      assunto: suporteRegistros.assunto,
      mensagem: suporteRegistros.mensagem,
      requestId: suporteRegistros.requestId,
      criadoEm: suporteRegistros.criadoEm,
    })
    .from(suporteRegistros)
    .innerJoin(empresas, eq(empresas.id, suporteRegistros.tenantId))
    .where(tipo ? eq(suporteRegistros.tipo, tipo) : undefined)
    .orderBy(desc(suporteRegistros.criadoEm))
    .limit(100);
}

/**
 * Reclassifica a prioridade de um chamado pelo dono e grava registro obrigatório em auditoria.
 */
export async function reclassificarPrioridadeDono(
  db: Database,
  entrada: { id: string; prioridade: PrioridadeSuporteDono; motivo: string },
) {
  return db.transaction(async (tx) => {
    const [atual] = await tx.select().from(suporteRegistros).where(eq(suporteRegistros.id, entrada.id)).limit(1);
    if (!atual) {
      throw new Error(`Registro de suporte ${entrada.id} não encontrado.`);
    }

    const [atualizado] = await tx
      .update(suporteRegistros)
      .set({ prioridade: entrada.prioridade, atualizadoEm: new Date() })
      .where(eq(suporteRegistros.id, atual.id))
      .returning();

    await tx.insert(auditoria).values({
      tenantId: atual.tenantId,
      autorTipo: 'DONO',
      acao: 'SUPORTE_PRIORIDADE_RECLASSIFICADA',
      alvoTipo: 'suporte_registros',
      alvoId: atual.id,
      estadoAnterior: { prioridade: atual.prioridade },
      estadoNovo: { prioridade: entrada.prioridade },
      motivo: entrada.motivo.trim(),
    });

    return atualizado;
  });
}
