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
import { ListarTransportadorasQuery } from './dto/listar-transportadoras.query';
import { AtualizarTransportadoraDto, CriarTransportadoraDto } from './dto/transportadora-mutacao.dto';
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

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastra uma nova transportadora (somente ADMIN)' })
  @ApiCreatedResponse({ type: TransportadoraResponseDto })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  criar(@Body() dto: CriarTransportadoraDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza uma transportadora (somente ADMIN)' })
  @ApiOkResponse({ type: TransportadoraResponseDto })
  @ApiNotFoundResponse({ description: 'Transportadora não encontrada' })
  @ApiConflictResponse({ description: 'Nome já cadastrado' })
  atualizar(
    @Param() { id }: IdParam,
    @Body() dto: AtualizarTransportadoraDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.service.atualizar(id, dto, usuario.id);
  }

  @Delete(':id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Exclui uma transportadora sem vínculos (somente ADMIN)' })
  @ApiNotFoundResponse({ description: 'Transportadora não encontrada' })
  @ApiConflictResponse({ description: 'Registro possui vínculos' })
  excluir(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.excluir(id, usuario.id);
  }
}
