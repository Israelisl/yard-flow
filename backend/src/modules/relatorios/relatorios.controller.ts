import { Controller, Get, Header, Query, StreamableFile } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ListarCacambasQuery } from '../cacambas/dto/listar-cacambas.query';
import { ResumoQuery } from '../dashboard/dto/resumo.query';
import { ExportarMovimentacoesQuery } from '../movimentacoes/dto/listar-movimentacoes.query';
import { RelatoriosService } from './relatorios.service';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@ApiTags('relatorios')
@Perfis('ADMIN', 'CONTROLE', 'AUDITOR')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller('relatorios')
export class RelatoriosController {
  constructor(private readonly service: RelatoriosService) {}

  @Get('cacambas.xlsx')
  @Header('Content-Type', XLSX_MIME)
  @Header('Content-Disposition', 'attachment; filename="cacambas.xlsx"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Exporta caçambas filtradas em planilha .xlsx (em memória, anti formula injection)' })
  @ApiOkResponse({ description: 'Arquivo .xlsx' })
  async cacambas(@Query() query: ListarCacambasQuery, @CurrentUser() usuario: UsuarioAutenticado) {
    return new StreamableFile(await this.service.exportarCacambas(query, usuario));
  }

  @Get('estoque-subcontratadas.xlsx')
  @Header('Content-Type', XLSX_MIME)
  @Header('Content-Disposition', 'attachment; filename="estoque-subcontratadas.xlsx"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Exporta estoque em subcontratadas em planilha .xlsx' })
  @ApiOkResponse({ description: 'Arquivo .xlsx' })
  async estoqueSubcontratadas(@Query() query: ResumoQuery, @CurrentUser() usuario: UsuarioAutenticado) {
    return new StreamableFile(await this.service.exportarEstoqueSubcontratadas(usuario, query.proprietarioId));
  }

  @Get('movimentacoes.xlsx')
  @Header('Content-Type', XLSX_MIME)
  @Header('Content-Disposition', 'attachment; filename="movimentacoes.xlsx"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Exporta as movimentações de um período (de/ate obrigatórios) em planilha .xlsx' })
  @ApiOkResponse({ description: 'Arquivo .xlsx' })
  async movimentacoes(@Query() query: ExportarMovimentacoesQuery, @CurrentUser() usuario: UsuarioAutenticado) {
    return new StreamableFile(await this.service.exportarMovimentacoes(query, usuario));
  }
}
