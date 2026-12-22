import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { MateriaisController } from './materiais.controller';
import { MateriaisService } from './materiais.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [MateriaisController],
  providers: [MateriaisService],
})
export class MateriaisModule {}
