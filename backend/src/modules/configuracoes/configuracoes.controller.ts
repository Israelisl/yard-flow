import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ConfiguracoesService } from './configuracoes.service';
import { AlterarComparacaoPesoDto, AtualizarConfiguracoesDto } from './dto/atualizar-configuracoes.dto';

@ApiTags('configuracoes')
@Controller('configuracoes')
export class ConfiguracoesController {
  constructor(private readonly service: ConfiguracoesService) {}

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
