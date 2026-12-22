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
import { CacambasService } from './cacambas.service';
import { AtualizarCacambaDto, CriarCacambaDto } from './dto/cacamba-mutacao.dto';
import { CacambaResponseDto } from './dto/cacamba-response.dto';
import { ListarCacambasPaginadasQuery } from './dto/listar-cacambas.query';

@ApiTags('cacambas')
@Controller('cacambas')
export class CacambasController {
  constructor(private readonly service: CacambasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as caçambas com local, material e proprietário, com filtros opcionais' })
  @ApiOkResponse({ type: CacambaResponseDto, isArray: true })
  listar(@Query() { limite, deslocamento, ...filtro }: ListarCacambasPaginadasQuery) {
    return this.service.listar(filtro, limite, deslocamento);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma caçamba pelo id' })
  @ApiOkResponse({ type: CacambaResponseDto })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada' })
  buscarPorId(@Param() { id }: IdParam) {
    return this.service.buscarPorId(id);
  }

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastra uma nova caçamba (somente ADMIN)' })
  @ApiCreatedResponse({ type: CacambaResponseDto })
  @ApiConflictResponse({ description: 'Número já cadastrado' })
  criar(@Body() dto: CriarCacambaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza dados cadastrais de uma caçamba (somente ADMIN)' })
  @ApiOkResponse({ type: CacambaResponseDto })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada' })
  @ApiConflictResponse({ description: 'Número já cadastrado' })
  atualizar(@Param() { id }: IdParam, @Body() dto: AtualizarCacambaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.atualizar(id, dto, usuario.id);
  }

  @Delete(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Exclui uma caçamba sem vínculos (somente ADMIN)' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada' })
  @ApiConflictResponse({ description: 'Registro possui vínculos' })
  excluir(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.excluir(id, usuario.id);
  }
}
