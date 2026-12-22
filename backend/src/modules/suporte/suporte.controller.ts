import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CABECALHO_IDEMPOTENCIA, ChaveIdempotencia } from '../../common/idempotencia';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { AbrirChamadoDto, EnviarFeedbackDto } from './dto/suporte.dto';
import { SuporteService } from './suporte.service';

const LIMITE_CANAL = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('suporte')
@Controller('suporte')
export class SuporteController {
  constructor(private readonly service: SuporteService) {}

  @Post('chamados')
  @Perfis('ADMIN')
  @Throttle(LIMITE_CANAL)
  @ApiHeader(CABECALHO_IDEMPOTENCIA)
  @ApiOperation({ summary: 'Abre chamado de suporte técnico (exclusivo para ADMIN)' })
  abrirChamado(
    @CurrentUser() admin: UsuarioAutenticado,
    @Body() dto: AbrirChamadoDto,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.abrirChamado(admin, dto, chave);
  }

  @Get('chamados')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Lista chamados de suporte da empresa (exclusivo para ADMIN)' })
  listarChamados() {
    return this.service.listarChamados();
  }

  @Post('feedback')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR')
  @Throttle(LIMITE_CANAL)
  @ApiOperation({ summary: 'Envia sugestão ou feedback sobre o sistema' })
  enviarFeedback(@CurrentUser() usuario: UsuarioAutenticado, @Body() dto: EnviarFeedbackDto) {
    return this.service.enviarFeedback(usuario, dto);
  }
}
