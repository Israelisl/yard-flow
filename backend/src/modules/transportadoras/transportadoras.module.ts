import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { TransportadorasController } from './transportadoras.controller';
import { TransportadorasService } from './transportadoras.service';

@Module({
  imports: [DatabaseModule],
  controllers: [TransportadorasController],
  providers: [TransportadorasService],
})
export class TransportadorasModule {}
