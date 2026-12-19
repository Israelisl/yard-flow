import { ConfigService } from '@nestjs/config';
import type { Database } from '../db/db.module';
import { CacambasService } from '../modules/cacambas/cacambas.service';
import { MovimentacoesService } from '../modules/movimentacoes/movimentacoes.service';

/**
 * O serviço de movimentações montado à mão, sem subir a API, com a tolerância de peso escolhida
 * (4% é o padrão do sistema). Os testes de integração do serviço usam este atalho.
 */
export function criarMovimentacoesService(db: Database, toleranciaPercent = 4) {
  return new MovimentacoesService(
    db,
    new CacambasService(db),
    new ConfigService({ TOLERANCIA_PESO_PERCENT: toleranciaPercent }),
  );
}
