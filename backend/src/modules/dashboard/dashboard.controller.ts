import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { DashboardService } from './dashboard.service';
import { EstoqueSubcontratadasResponseDto } from './dto/estoque-subcontratadas-response.dto';
import { ResumoResponseDto } from './dto/resumo-response.dto';
import { ResumoQuery } from './dto/resumo.query';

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

  @Get('paradas')
  @ApiOperation({ summary: 'Caçambas paradas há mais de N dias (respeitando o teto configurável da empresa)' })
  paradas(@Query('dias') diasRaw?: string) {
    const dias = diasRaw !== undefined ? Number(diasRaw) : undefined;
    return this.service.cacambasParadas(dias);
  }

  @Get('pendencias-operacionais')
  @ApiOperation({ summary: 'Coletas programadas, coletadas sem NF de venda e divergências (quando ativas)' })
  pendenciasOperacionais(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.pendenciasOperacionais(usuario);
  }
}
