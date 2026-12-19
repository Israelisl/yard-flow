import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { ResumoQuery } from './dto/resumo.query';
import { ResumoResponseDto } from './dto/resumo-response.dto';
import { EstoqueSubcontratadasResponseDto } from './dto/estoque-subcontratadas-response.dto';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('resumo')
  @ApiOperation({ summary: 'Quantidade de caçambas por situação, local, subcontratada e material em estoque' })
  @ApiOkResponse({ type: ResumoResponseDto })
  resumo(@Query() query: ResumoQuery) {
    return this.service.resumo(query.proprietarioId);
  }
  @Get('subcontratadas')
  @ApiOperation({ summary: 'Estoque nas subcontratadas: quantas caçambas, quais números e com qual material' })
  @ApiOkResponse({ type: EstoqueSubcontratadasResponseDto })
  estoqueSubcontratadas(@Query() query: ResumoQuery) {
    return this.service.estoqueSubcontratadas(query.proprietarioId);
  }
}
