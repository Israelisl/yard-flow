import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { ConsultaIaController } from './consulta-ia.controller';
import { ConsultaIaService } from './consulta-ia.service';

@Module({
  imports: [DatabaseModule, DashboardModule],
  controllers: [ConsultaIaController],
  providers: [ConsultaIaService],
})
export class ConsultaIaModule {}
