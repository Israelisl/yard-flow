import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { LocaisController } from './locais.controller';
import { LocaisService } from './locais.service';

@Module({
  imports: [DatabaseModule],
  controllers: [LocaisController],
  providers: [LocaisService],
})
export class LocaisModule {}
