import { Module } from '@nestjs/common';
import { SubcontratadasController } from './subcontratadas.controller';
import { SubcontratadasService } from './subcontratadas.service';

@Module({
  controllers: [SubcontratadasController],
  providers: [SubcontratadasService],
})
export class SubcontratadasModule {}
