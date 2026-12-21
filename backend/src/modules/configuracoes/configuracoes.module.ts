import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ConfiguracoesController } from './configuracoes.controller';
import { ConfiguracoesService } from './configuracoes.service';
import { MotoristaMascaraService } from './motorista-mascara.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule],
  controllers: [ConfiguracoesController],
  providers: [ConfiguracoesService, MotoristaMascaraService],
  exports: [ConfiguracoesService, MotoristaMascaraService],
})
export class ConfiguracoesModule {}
