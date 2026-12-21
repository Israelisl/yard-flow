import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { CacambasController } from './cacambas.controller';
import { CacambasService } from './cacambas.service';

@Module({
  imports: [DatabaseModule],
  controllers: [CacambasController],
  providers: [CacambasService],
  exports: [CacambasService],
})
export class CacambasModule {}
