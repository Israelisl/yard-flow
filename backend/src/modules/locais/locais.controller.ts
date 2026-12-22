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
import { ListarLocaisQuery } from './dto/listar-locais.query';
import { AtualizarLocalDto, CriarLocalDto } from './dto/local-mutacao.dto';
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

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastra um novo local de pátio (somente ADMIN)' })
  @ApiCreatedResponse({ type: LocalResponseDto })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  criar(@Body() dto: CriarLocalDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza um local de pátio (somente ADMIN)' })
  @ApiOkResponse({ type: LocalResponseDto })
  @ApiNotFoundResponse({ description: 'Local não encontrado' })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  atualizar(@Param() { id }: IdParam, @Body() dto: AtualizarLocalDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.atualizar(id, dto, usuario.id);
  }

  @Delete(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Exclui um local sem vínculos (somente ADMIN)' })
  @ApiNotFoundResponse({ description: 'Local não encontrado' })
  @ApiConflictResponse({ description: 'Registro possui vínculos' })
  excluir(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.excluir(id, usuario.id);
  }
}
