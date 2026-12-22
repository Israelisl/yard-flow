import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import { IdParam } from '../../common/dto/id-param.dto';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ListarSubcontratadasQuery } from './dto/listar-subcontratadas.query';
import { AtualizarSubcontratadaDto, CriarSubcontratadaDto } from './dto/subcontratada-mutacao.dto';
import { SubcontratadaResponseDto } from './dto/subcontratada-response.dto';
import { SubcontratadasService } from './subcontratadas.service';

@ApiTags('unidades-externas')
@Controller('subcontratadas')
export class SubcontratadasController {
  constructor(private readonly service: SubcontratadasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as unidades externas, em ordem alfabética' })
  @ApiOkResponse({ type: SubcontratadaResponseDto, isArray: true })
  listar(@Query() query: ListarSubcontratadasQuery) {
    return this.service.listar(query.ativo, query.tipoParceiro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma unidade externa pelo id' })
  @ApiOkResponse({ type: SubcontratadaResponseDto })
  @ApiNotFoundResponse({ description: 'Unidade externa não encontrada' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastra uma nova unidade externa (padrão UNIDADE_EXTERNA; somente ADMIN)' })
  @ApiCreatedResponse({ type: SubcontratadaResponseDto })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  criar(@Body() dto: CriarSubcontratadaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza uma unidade externa (somente ADMIN)' })
  @ApiOkResponse({ type: SubcontratadaResponseDto })
  @ApiNotFoundResponse({ description: 'Unidade externa não encontrada' })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  atualizar(
    @Param() { id }: IdParam,
    @Body() dto: AtualizarSubcontratadaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.service.atualizar(id, dto, usuario.id);
  }

  @Delete(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Exclui uma unidade externa sem vínculos (somente ADMIN)' })
  @ApiNotFoundResponse({ description: 'Unidade externa não encontrada' })
  @ApiConflictResponse({ description: 'Registro possui vínculos' })
  excluir(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.excluir(id, usuario.id);
  }
}
