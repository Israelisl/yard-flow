import { Module } from '@nestjs/common';
import { CacambasController } from './cacambas.controller';
import { CacambasService } from './cacambas.service';

@Module({
  controllers: [CacambasController],
  providers: [CacambasService],
  exports: [CacambasService],
})
export class CacambasModule {}
