import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { LocaisController } from './locais.controller';
import { LocaisService } from './locais.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [LocaisController],
  providers: [LocaisService],
})
export class LocaisModule {}
