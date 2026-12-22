import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { AuditoriaService } from './auditoria.service';
import { ListarAuditoriaQuery } from './dto/listar-auditoria.query';

@ApiTags('auditoria')
@Controller('auditoria')
export class AuditoriaController {
  constructor(
    private readonly service: AuditoriaService,
    private readonly motoristaMascara: MotoristaMascaraService,
  ) {}

  @Get()
  @Perfis('ADMIN', 'AUDITOR')
  @ApiOperation({ summary: 'Trilha de auditoria da empresa, da mais recente para a mais antiga (ADMIN e AUDITOR)' })
  async listar(@Query() query: ListarAuditoriaQuery, @CurrentUser() usuario: UsuarioAutenticado) {
    const { total, itens } = await this.service.listar(query);
    // o motivo é texto livre e pode citar um motorista, que o AUDITOR não pode identificar
    const mascarados = await this.motoristaMascara.aplicarEmRegistros(
      usuario,
      itens.map(({ motivo, ...item }) => ({ ...item, justificativa: motivo })),
    );
    return { total, itens: mascarados.map(({ justificativa, ...item }) => ({ ...item, motivo: justificativa })) };
  }
}
