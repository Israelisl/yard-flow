import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { CompradorasController } from './compradoras.controller';
import { CompradorasService } from './compradoras.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [CompradorasController],
  providers: [CompradorasService],
})
export class CompradorasModule {}
