import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { SuporteController } from './suporte.controller';
import { SuporteService } from './suporte.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [SuporteController],
  providers: [SuporteService],
})
export class SuporteModule {}
