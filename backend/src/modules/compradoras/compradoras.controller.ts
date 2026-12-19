import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdParam } from '../../common/dto/id-param.dto';
import { CompradoraResponseDto } from './dto/compradora-response.dto';
import { ListarCompradorasQuery } from './dto/listar-compradoras.query';
import { CompradorasService } from './compradoras.service';

@ApiTags('compradoras')
@Controller('compradoras')
export class CompradorasController {
  constructor(private readonly service: CompradorasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as compradoras com transportadora e materiais, em ordem alfabética' })
  @ApiOkResponse({ type: CompradoraResponseDto, isArray: true })
  listar(@Query() query: ListarCompradorasQuery) {
    return this.service.listar(query.ativo);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma compradora pelo id' })
  @ApiOkResponse({ type: CompradoraResponseDto })
  @ApiNotFoundResponse({ description: 'Compradora não encontrada' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }
}
