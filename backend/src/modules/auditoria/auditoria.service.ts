import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { obterRequestIdAtual } from '../../common/logging/request-context';
import { sanitizarObjetoLog, sanitizarTextoLog } from '../../common/logging/sanitizador-log';
import { auditoria } from '../../db/schema';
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

  async listar(filtros: { acao?: string; limite?: number } = {}) {
    const limite = Math.min(Math.max(filtros.limite ?? 50, 1), 200);
    return this.db.emTransacao(async (tx) => {
      const condicoes = filtros.acao ? [eq(auditoria.acao, filtros.acao)] : [];
      return tx
        .select()
        .from(auditoria)
        .where(condicoes.length ? and(...condicoes) : undefined)
        .orderBy(desc(auditoria.criadoEm))
        .limit(limite);
    });
  }
}
