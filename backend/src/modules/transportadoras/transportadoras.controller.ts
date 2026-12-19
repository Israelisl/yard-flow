import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdParam } from '../../common/dto/id-param.dto';
import { ListarTransportadorasQuery } from './dto/listar-transportadoras.query';
import { TransportadoraResponseDto } from './dto/transportadora-response.dto';
import { TransportadorasService } from './transportadoras.service';

@ApiTags('transportadoras')
@Controller('transportadoras')
export class TransportadorasController {
  constructor(private readonly service: TransportadorasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as transportadoras, em ordem alfabética' })
  @ApiOkResponse({ type: TransportadoraResponseDto, isArray: true })
  listar(@Query() query: ListarTransportadorasQuery) {
    return this.service.listar(query.ativo);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma transportadora pelo id' })
  @ApiOkResponse({ type: TransportadoraResponseDto })
  @ApiNotFoundResponse({ description: 'Transportadora não encontrada' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }
}
