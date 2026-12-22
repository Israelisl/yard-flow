import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { CacambasModule } from '../cacambas/cacambas.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ConfiguracoesModule } from '../configuracoes/configuracoes.module';
import { MovimentacoesController } from './movimentacoes.controller';
import { MovimentacoesService } from './movimentacoes.service';

@Module({
  imports: [DatabaseModule, AuditoriaModule, CacambasModule, ConfiguracoesModule],
  controllers: [MovimentacoesController],
  providers: [MovimentacoesService],
  exports: [MovimentacoesService],
})
export class MovimentacoesModule {}
