import { Global, Module } from '@nestjs/common';
import { SheetsMirrorService } from './sheets-mirror.service';

@Global()
@Module({
  providers: [SheetsMirrorService],
  exports: [SheetsMirrorService],
})
export class SheetsMirrorModule {}
