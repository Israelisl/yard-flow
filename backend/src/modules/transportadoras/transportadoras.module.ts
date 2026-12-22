import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { TransportadorasController } from './transportadoras.controller';
import { TransportadorasService } from './transportadoras.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [TransportadorasController],
  providers: [TransportadorasService],
})
export class TransportadorasModule {}
