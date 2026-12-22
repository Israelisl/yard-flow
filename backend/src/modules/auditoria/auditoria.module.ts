import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AuditoriaController],
  // direto, e não pelo ConfiguracoesModule, que já depende deste módulo
  providers: [AuditoriaService, MotoristaMascaraService],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
