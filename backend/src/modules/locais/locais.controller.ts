import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdParam } from '../../common/dto/id-param.dto';
import { ListarLocaisQuery } from './dto/listar-locais.query';
import { LocalResponseDto } from './dto/local-response.dto';
import { LocaisService } from './locais.service';

@ApiTags('locais')
@Controller('locais')
export class LocaisController {
  constructor(private readonly service: LocaisService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os locais, em ordem alfabética' })
  @ApiOkResponse({ type: LocalResponseDto, isArray: true })
  listar(@Query() query: ListarLocaisQuery) {
    return this.service.listar(query.ativo);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca um local pelo id' })
  @ApiOkResponse({ type: LocalResponseDto })
  @ApiNotFoundResponse({ description: 'Local não encontrado' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }
}
