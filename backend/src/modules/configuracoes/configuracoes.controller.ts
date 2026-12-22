import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import { IdParam } from '../../common/dto/id-param.dto';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ConfiguracoesService } from './configuracoes.service';
import {
  AlterarComparacaoPesoDto,
  ApelidosMotoristaDto,
  AtualizarConfiguracoesDto,
} from './dto/atualizar-configuracoes.dto';
import { MotoristaMascaraService } from './motorista-mascara.service';

@ApiTags('configuracoes')
@Controller('configuracoes')
export class ConfiguracoesController {
  constructor(
    private readonly service: ConfiguracoesService,
    private readonly motoristas: MotoristaMascaraService,
  ) {}

  @Get('motoristas')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Lista os motoristas já lançados com pseudônimo e apelidos (somente ADMIN)' })
  listarMotoristas(@CurrentUser() admin: UsuarioAutenticado) {
    return this.motoristas.listarMotoristas(admin.tenantId);
  }

  @Patch('motoristas/:id')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Define os apelidos de um motorista, mascarados nas justificativas vistas pelo AUDITOR' })
  definirApelidos(
    @CurrentUser() admin: UsuarioAutenticado,
    @Param() { id }: IdParam,
    @Body() dto: ApelidosMotoristaDto,
  ) {
    return this.service.definirApelidos(admin, id, dto.apelidos);
  }

  @Get()
  @ApiOperation({ summary: 'Retorna as configurações da empresa ativa e permissões de cada perfil' })
  obter(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.service.obter(usuario.tenantId);
  }

  @Patch()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Atualiza configurações da empresa (rótulos cosméticos, tolerância, dias parada, auditor)' })
  atualizar(@CurrentUser() admin: UsuarioAutenticado, @Body() dto: AtualizarConfiguracoesDto) {
    return this.service.atualizar(admin, dto);
  }

  @Patch('comparacao-peso')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Liga ou desliga a comparação de peso exigindo reautenticação e auditoria' })
  alterarComparacaoPeso(@CurrentUser() admin: UsuarioAutenticado, @Body() dto: AlterarComparacaoPesoDto) {
    return this.service.alterarComparacaoPeso(admin, dto);
  }
}
