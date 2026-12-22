import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { SubcontratadasController } from './subcontratadas.controller';
import { SubcontratadasService } from './subcontratadas.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [SubcontratadasController],
  providers: [SubcontratadasService],
})
export class SubcontratadasModule {}
