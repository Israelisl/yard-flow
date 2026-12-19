import { Module } from '@nestjs/common';
import { CompradorasController } from './compradoras.controller';
import { CompradorasService } from './compradoras.service';

@Module({
  controllers: [CompradorasController],
  providers: [CompradorasService],
})
export class CompradorasModule {}
