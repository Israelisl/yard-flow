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
import { ListarMateriaisQuery } from './dto/listar-materiais.query';
import { AtualizarMaterialDto, CriarMaterialDto } from './dto/material-mutacao.dto';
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

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastra um novo material (somente ADMIN)' })
  @ApiCreatedResponse({ type: MaterialResponseDto })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  criar(@Body() dto: CriarMaterialDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza um material (somente ADMIN)' })
  @ApiOkResponse({ type: MaterialResponseDto })
  @ApiNotFoundResponse({ description: 'Material não encontrado' })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  atualizar(@Param() { id }: IdParam, @Body() dto: AtualizarMaterialDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.atualizar(id, dto, usuario.id);
  }

  @Delete(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Exclui um material sem vínculos (somente ADMIN)' })
  @ApiNotFoundResponse({ description: 'Material não encontrado' })
  @ApiConflictResponse({ description: 'Registro possui vínculos' })
  excluir(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.excluir(id, usuario.id);
  }
}
