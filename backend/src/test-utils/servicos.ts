import { ConfigService } from '@nestjs/config';
import type { Database } from '../db/db.types';
import { EMPRESA_DEMO_ID } from '../db/schema';
import { obterTenantAtual, TenantDbService } from '../db/tenant-db.service';
import { AuditoriaService } from '../modules/auditoria/auditoria.service';
import { CacambasService } from '../modules/cacambas/cacambas.service';
import { MovimentacoesService } from '../modules/movimentacoes/movimentacoes.service';

export function criarTenantDbDeTeste(db: Database, tenantIdPadrao: string = EMPRESA_DEMO_ID): TenantDbService {
  const tenantDb = new TenantDbService(db);
  const originalEmTransacao = tenantDb.emTransacao.bind(tenantDb);
  tenantDb.emTransacao = (fn, tenantIdExplicito) =>
    originalEmTransacao(fn, tenantIdExplicito ?? obterTenantAtual() ?? tenantIdPadrao);
  return tenantDb;
}

/**
 * O serviço de movimentações montado à mão, sem subir a API, com a tolerância de peso escolhida
 * (4% é o padrão do sistema). Os testes de integração do serviço usam este atalho.
 */
export function criarMovimentacoesService(
  db: Database,
  toleranciaPercent = 4,
  tenantIdPadrao: string = EMPRESA_DEMO_ID,
) {
  const tenantDb = criarTenantDbDeTeste(db, tenantIdPadrao);

  const auditoria = new AuditoriaService(tenantDb);
  return new MovimentacoesService(
    tenantDb,
    new CacambasService(tenantDb, auditoria),
    new ConfigService({ TOLERANCIA_PESO_PERCENT: toleranciaPercent }),
    auditoria,
  );
}
