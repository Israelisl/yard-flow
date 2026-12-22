import { Inject, Logger, Module, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Database } from './db.types';
import * as schema from './schema';
import { DRIZZLE_INTERNO, PG_POOL_INTERNO, TenantDbService } from './tenant-db.service';

export type { Database } from './db.types';

/**
 * Confere no boot se a role conectada ao PostgreSQL ignora RLS (rolsuper ou rolbypassrls).
 * Em produção, recusa iniciar sem expor DATABASE_URL; fora de produção, registra aviso.
 */
export async function verificarRoleRuntimeNoBoot(
  pool: Pick<Pool, 'query'>,
  emProducao: boolean,
  logger: Pick<Logger, 'warn'> = new Logger('Database'),
): Promise<void> {
  const res = await pool.query<{ usuario: string; rolsuper: boolean; rolbypassrls: boolean }>(
    'SELECT current_user AS usuario, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
  );
  const linha = res.rows[0];
  if (!linha) return;

  if (linha.rolsuper || linha.rolbypassrls) {
    const msg = `Role de banco "${linha.usuario}" possui privilégio que ignora RLS (rolsuper=${linha.rolsuper}, rolbypassrls=${linha.rolbypassrls}). Use yard_flow_app em produção.`;
    if (emProducao) {
      throw new Error(msg);
    }
    logger.warn(msg);
  }
}

/**
 * Módulo de banco sem @Global() e sem exportar DRIZZLE/PG_POOL:
 * módulos de negócio recebem exclusivamente o TenantDbService (wrapper transacional).
 */
@Module({
  providers: [
    {
      provide: PG_POOL_INTERNO,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('Database');
        const pool = new Pool({
          connectionString: config.getOrThrow<string>('DATABASE_URL'),
          connectionTimeoutMillis: 10_000,
          statement_timeout: 15_000,
          idle_in_transaction_session_timeout: 15_000,
        });
        // o pool só escuta erros de conexão ociosa; sem isto, o timeout de uma transação parada derruba o processo
        pool.on('connect', (cliente) => {
          cliente.on('error', (err) => logger.error(`Conexão do Postgres encerrada: ${err.message}`));
        });
        // sem isso, uma queda do banco com conexão ociosa derruba o processo inteiro
        pool.on('error', (err) => logger.error(`Erro inesperado no pool do Postgres: ${err.message}`));
        return pool;
      },
    },
    {
      provide: DRIZZLE_INTERNO,
      inject: [PG_POOL_INTERNO],
      useFactory: (pool: Pool): Database => drizzle(pool, { schema }),
    },
    TenantDbService,
  ],
  exports: [TenantDbService],
})
export class DatabaseModule implements OnModuleInit, OnApplicationShutdown {
  constructor(@Inject(PG_POOL_INTERNO) private readonly pool: Pool) {}

  async onModuleInit() {
    await verificarRoleRuntimeNoBoot(this.pool, process.env.NODE_ENV === 'production');
  }

  async onApplicationShutdown() {
    await this.pool.end();
    new Logger('Database').log('Conexões com o banco encerradas');
  }
}
