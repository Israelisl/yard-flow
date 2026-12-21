import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { ConfiguracoesModule } from '../configuracoes/configuracoes.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [DatabaseModule, ConfiguracoesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
