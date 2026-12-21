import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Database } from './db.types';

export const DRIZZLE_INTERNO = Symbol('DRIZZLE_INTERNO');
export const PG_POOL_INTERNO = Symbol('PG_POOL_INTERNO');

export type Transacao = Parameters<Parameters<Database['transaction']>[0]>[0];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tenantStorage = new AsyncLocalStorage<string>();

export function executarComTenant<T>(tenantId: string, fn: () => T): T {
  return tenantStorage.run(tenantId, fn);
}

export function obterTenantAtual(): string | undefined {
  return tenantStorage.getStore();
}

/**
 * Wrapper obrigatório para acesso a dados de empresa sob FORCE RLS.
 * Toda consulta de negócio abre transação e aplica set_config('app.tenant_id', $1, true).
 */
@Injectable()
export class TenantDbService {
  constructor(@Inject(DRIZZLE_INTERNO) private readonly db: Database) {}

  async emTransacao<T>(fn: (tx: Transacao) => Promise<T>, tenantIdExplicito?: string): Promise<T> {
    const tenantId = tenantIdExplicito ?? tenantStorage.getStore();
    if (!tenantId || !UUID_REGEX.test(tenantId)) {
      throw new UnauthorizedException('Contexto de empresa ausente ou inválido.');
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`);
      return fn(tx);
    });
  }

  /**
   * Uso restrito às tabelas da lista explícita global (empresas, tentativas_login).
   * Sob FORCE RLS com role de runtime, qualquer tabela de negócio retorna 0 linhas aqui.
   */
  semContextoGlobal<T>(fn: (db: Database) => Promise<T>): Promise<T> {
    return fn(this.db);
  }

  async verificarConexao(): Promise<void> {
    await this.db.execute(sql`SELECT 1`);
  }
}
