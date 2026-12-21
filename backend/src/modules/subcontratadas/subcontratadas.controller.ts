import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdParam } from '../../common/dto/id-param.dto';
import { ListarSubcontratadasQuery } from './dto/listar-subcontratadas.query';
import { SubcontratadaResponseDto } from './dto/subcontratada-response.dto';
import { SubcontratadasService } from './subcontratadas.service';

@ApiTags('subcontratadas')
@Controller('subcontratadas')
export class SubcontratadasController {
  constructor(private readonly service: SubcontratadasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as subcontratadas, em ordem alfabética' })
  @ApiOkResponse({ type: SubcontratadaResponseDto, isArray: true })
  listar(@Query() query: ListarSubcontratadasQuery) {
    return this.service.listar(query.ativo, query.tipoParceiro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma subcontratada pelo id' })
  @ApiOkResponse({ type: SubcontratadaResponseDto })
  @ApiNotFoundResponse({ description: 'Subcontratada não encontrada' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }
}
