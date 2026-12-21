import { Inject, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Database } from './db.types';
import * as schema from './schema';
import { DRIZZLE_INTERNO, PG_POOL_INTERNO, TenantDbService } from './tenant-db.service';

export type { Database } from './db.types';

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
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL_INTERNO) private readonly pool: Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
    new Logger('Database').log('Conexões com o banco encerradas');
  }
}
