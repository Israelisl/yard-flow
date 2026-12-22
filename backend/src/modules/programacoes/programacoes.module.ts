import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ConfiguracoesModule } from '../configuracoes/configuracoes.module';
import { ProgramacoesController } from './programacoes.controller';
import { ProgramacoesService } from './programacoes.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule, ConfiguracoesModule],
  controllers: [ProgramacoesController],
  providers: [ProgramacoesService],
  exports: [ProgramacoesService],
})
export class ProgramacoesModule {}
