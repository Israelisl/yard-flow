import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import { IdParam } from '../../common/dto/id-param.dto';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { CriarProgramacaoDto } from './dto/criar-programacao.dto';
import { ListarProgramacoesQuery } from './dto/listar-programacoes.query';
import { ProgramacaoResponseDto } from './dto/programacao-response.dto';
import { ProgramacoesService } from './programacoes.service';

@ApiTags('programacoes')
@Controller('programacoes')
export class ProgramacoesController {
  constructor(
    private readonly service: ProgramacoesService,
    private readonly motoristaMascara: MotoristaMascaraService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lista a programação diária de coletas, com filtros opcionais',
    description: 'Sem limite devolve as 1.000 de data mais recente; as anteriores vêm com deslocamento.',
  })
  @ApiOkResponse({ type: ProgramacaoResponseDto, isArray: true })
  async listar(@Query() query: ListarProgramacoesQuery, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.motoristaMascara.aplicarEmRegistros(usuario, await this.service.listar(query));
  }

  @Post()
  @Perfis('ADMIN', 'CONTROLE')
  @ApiOperation({
    summary: 'Agenda a coleta de uma caçamba cheia e não bloqueada',
    description:
      'Somente caçambas cheias para venda e desbloqueadas entram na programação. ' +
      'Impede agendamento duplo ativo via trava for(update) e constraint única parcial no banco.',
  })
  @ApiCreatedResponse({ type: ProgramacaoResponseDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos ou campo desconhecido' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'Caçamba não está cheia (CACAMBA_NAO_ESTA_CHEIA), está bloqueada (CACAMBA_BLOQUEADA_PARA_PROGRAMACAO) ' +
      'ou já está programada (CACAMBA_JA_PROGRAMADA)',
  })
  @ApiUnprocessableEntityResponse({ description: 'Compradora inexistente ou inativa' })
  criar(@Body() dto: CriarProgramacaoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.criar(dto, usuario.id);
  }

  @Patch(':id/cancelar')
  @Perfis('ADMIN', 'CONTROLE')
  @ApiOperation({ summary: 'Cancela uma programação de coleta agendada' })
  @ApiOkResponse({ type: ProgramacaoResponseDto })
  @ApiNotFoundResponse({ description: 'Programação não encontrada (PROGRAMACAO_NAO_ENCONTRADA)' })
  @ApiConflictResponse({ description: 'Programação já concluída ou cancelada (PROGRAMACAO_NAO_ESTA_AGENDADA)' })
  cancelar(@Param() { id }: IdParam, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.cancelar(id, usuario.id);
  }
}
