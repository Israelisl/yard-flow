import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdParam } from '../../common/dto/id-param.dto';
import { ListarMateriaisQuery } from './dto/listar-materiais.query';
import { MaterialResponseDto } from './dto/material-response.dto';
import { MateriaisService } from './materiais.service';

@ApiTags('materiais')
@Controller('materiais')
export class MateriaisController {
  constructor(private readonly service: MateriaisService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os materiais com o nome da compradora, em ordem alfabética' })
  @ApiOkResponse({ type: MaterialResponseDto, isArray: true })
  listar(@Query() query: ListarMateriaisQuery) {
    return this.service.listar(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca um material pelo id' })
  @ApiOkResponse({ type: MaterialResponseDto })
  @ApiNotFoundResponse({ description: 'Material não encontrado' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }
}
