import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../../../db/db.module';
import { AuditoriaModule } from '../../auditoria/auditoria.module';
import { EspelhoFilaService } from './espelho-fila.service';
import { SheetsMirrorService } from './sheets-mirror.service';

@Global()
@Module({
  imports: [DatabaseModule, AuditoriaModule],
  providers: [SheetsMirrorService, EspelhoFilaService],
  exports: [SheetsMirrorService, EspelhoFilaService],
})
export class SheetsMirrorModule {}
