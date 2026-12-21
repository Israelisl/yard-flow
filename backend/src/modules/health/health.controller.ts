import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { TenantDbService } from '../../db/tenant-db.service';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly tenantDb: TenantDbService) {}

  @Get()
  @ApiOperation({ summary: 'Verifica se a API e o banco de dados estão respondendo' })
  async check() {
    try {
      await this.tenantDb.verificarConexao();
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
  }
}
