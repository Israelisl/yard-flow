import { Module } from '@nestjs/common';
import { ProgramacoesController } from './programacoes.controller';
import { ProgramacoesService } from './programacoes.service';

@Module({
  controllers: [ProgramacoesController],
  providers: [ProgramacoesService],
  exports: [ProgramacoesService],
})
export class ProgramacoesModule {}
