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
import { AtualizarCompradoraDto, CriarCompradoraDto } from './dto/compradora-mutacao.dto';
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

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastra uma nova compradora (somente ADMIN)' })
  @ApiCreatedResponse({ type: CompradoraResponseDto })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  criar(@Body() dto: CriarCompradoraDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza uma compradora (somente ADMIN)' })
  @ApiOkResponse({ type: CompradoraResponseDto })
  @ApiNotFoundResponse({ description: 'Compradora não encontrada' })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  atualizar(@Param() { id }: IdParam, @Body() dto: AtualizarCompradoraDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.atualizar(id, dto, usuario.id);
  }

  @Delete(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Exclui uma compradora sem vínculos (somente ADMIN)' })
  @ApiNotFoundResponse({ description: 'Compradora não encontrada' })
  @ApiConflictResponse({ description: 'Registro possui vínculos' })
  excluir(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.excluir(id, usuario.id);
  }
}
