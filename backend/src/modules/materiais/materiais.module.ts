import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../db/db.module';
import { MateriaisController } from './materiais.controller';
import { MateriaisService } from './materiais.service';

@Module({
  imports: [DatabaseModule],
  controllers: [MateriaisController],
  providers: [MateriaisService],
})
export class MateriaisModule {}
