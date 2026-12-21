import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { CacambasModule } from '../cacambas/cacambas.module';
import { ConfiguracoesModule } from '../configuracoes/configuracoes.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { MovimentacoesModule } from '../movimentacoes/movimentacoes.module';
import { RelatoriosController } from './relatorios.controller';
import { RelatoriosService } from './relatorios.service';

@Module({
  imports: [DatabaseModule, CacambasModule, ConfiguracoesModule, DashboardModule, MovimentacoesModule],
  controllers: [RelatoriosController],
  providers: [RelatoriosService],
})
export class RelatoriosModule {}
