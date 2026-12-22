import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { obterRequestIdAtual } from '../../common/logging/request-context';
import { sanitizarObjetoLog, sanitizarTextoLog } from '../../common/logging/sanitizador-log';
import { auditoria, usuarios } from '../../db/schema';
import type { ListarAuditoriaQuery } from './dto/listar-auditoria.query';
import { obterTenantAtual, TenantDbService, type Transacao } from '../../db/tenant-db.service';

export type AutorAuditoriaTipo = 'USUARIO' | 'SISTEMA' | 'DONO';

export interface RegistroAuditoriaInput {
  tenantId?: string;
  autorUsuarioId?: number | null;
  autorTipo: AutorAuditoriaTipo;
  acao: string;
  alvoTipo: string;
  alvoId: string;
  estadoAnterior?: Record<string, unknown> | null;
  estadoNovo?: Record<string, unknown> | null;
  motivo?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditoriaService {
  constructor(private readonly db: TenantDbService) {}

  async registrar(entrada: RegistroAuditoriaInput, txExistente?: Transacao) {
    const gravar = async (tx: Transacao, tenantId: string) => {
      const [criado] = await tx
        .insert(auditoria)
        .values({
          tenantId,
          autorUsuarioId: entrada.autorUsuarioId ?? null,
          autorTipo: entrada.autorTipo,
          acao: sanitizarTextoLog(entrada.acao).slice(0, 80),
          alvoTipo: sanitizarTextoLog(entrada.alvoTipo).slice(0, 60),
          alvoId: sanitizarTextoLog(entrada.alvoId).slice(0, 120),
          estadoAnterior: sanitizarObjetoLog(entrada.estadoAnterior),
          estadoNovo: sanitizarObjetoLog(entrada.estadoNovo),
          motivo: entrada.motivo ? sanitizarTextoLog(entrada.motivo) : null,
          requestId: entrada.requestId ?? obterRequestIdAtual() ?? null,
        })
        .returning();
      return criado;
    };

    if (txExistente) {
      const tenantId = entrada.tenantId ?? obterTenantAtual();
      if (!tenantId) {
        throw new Error('tenantId obrigatório ao registrar auditoria em transação existente.');
      }
      return gravar(txExistente, tenantId);
    }

    return this.db.emTransacao((tx) => {
      const tenantId = entrada.tenantId ?? obterTenantAtual();
      if (!tenantId) {
        throw new Error('tenantId obrigatório ao registrar auditoria.');
      }
      return gravar(tx, tenantId);
    }, entrada.tenantId);
  }

  async listar(f: ListarAuditoriaQuery = {}) {
    const filtro = and(
      f.acao ? eq(auditoria.acao, f.acao) : undefined,
      f.alvoTipo ? eq(auditoria.alvoTipo, f.alvoTipo) : undefined,
      f.alvoId ? eq(auditoria.alvoId, f.alvoId) : undefined,
      f.de ? gte(auditoria.criadoEm, sql`${f.de}::date::timestamp at time zone 'America/Sao_Paulo'`) : undefined,
      f.ate ? lt(auditoria.criadoEm, sql`(${f.ate}::date + 1)::timestamp at time zone 'America/Sao_Paulo'`) : undefined,
    );
    return this.db.emTransacao(async (tx) => {
      const itens = await tx
        .select({
          id: auditoria.id,
          criadoEm: auditoria.criadoEm,
          autorTipo: auditoria.autorTipo,
          autor: { id: usuarios.id, nome: usuarios.nome },
          acao: auditoria.acao,
          alvoTipo: auditoria.alvoTipo,
          alvoId: auditoria.alvoId,
          estadoAnterior: auditoria.estadoAnterior,
          estadoNovo: auditoria.estadoNovo,
          motivo: auditoria.motivo,
          requestId: auditoria.requestId,
        })
        .from(auditoria)
        .leftJoin(usuarios, eq(auditoria.autorUsuarioId, usuarios.id))
        .where(filtro)
        .orderBy(desc(auditoria.criadoEm), desc(auditoria.id))
        .limit(f.limite ?? 50)
        .offset(f.deslocamento ?? 0);
      const [{ total }] = await tx.select({ total: count() }).from(auditoria).where(filtro);
      return { total, itens };
    });
  }
}
