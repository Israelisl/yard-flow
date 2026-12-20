import { Module } from '@nestjs/common';
import { CacambasModule } from '../cacambas/cacambas.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { MovimentacoesModule } from '../movimentacoes/movimentacoes.module';
import { RelatoriosController } from './relatorios.controller';
import { RelatoriosService } from './relatorios.service';

@Module({
  imports: [CacambasModule, DashboardModule, MovimentacoesModule],
  controllers: [RelatoriosController],
  providers: [RelatoriosService],
})
export class RelatoriosModule {}
