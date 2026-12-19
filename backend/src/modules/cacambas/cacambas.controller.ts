import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdParam } from '../../common/dto/id-param.dto';
import { CacambasService } from './cacambas.service';
import { CacambaResponseDto } from './dto/cacamba-response.dto';
import { ListarCacambasQuery } from './dto/listar-cacambas.query';

@ApiTags('cacambas')
@Controller('cacambas')
export class CacambasController {
  constructor(private readonly service: CacambasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as caçambas com local, material e proprietário, com filtros opcionais' })
  @ApiOkResponse({ type: CacambaResponseDto, isArray: true })
  listar(@Query() query: ListarCacambasQuery) {
    return this.service.listar(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma caçamba pelo id' })
  @ApiOkResponse({ type: CacambaResponseDto })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }
}
