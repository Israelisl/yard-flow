import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import { IdParam } from '../../common/dto/id-param.dto';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { AtualizarUsuarioDto } from './dto/atualizar-usuario.dto';
import { CriarUsuarioDto } from './dto/criar-usuario.dto';
import { UsuariosService } from './usuarios.service';

@ApiTags('usuarios')
@Perfis('ADMIN')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  @ApiOperation({ summary: 'Lista usuários da empresa (somente ADMIN)' })
  listar() {
    return this.usuarios.listar();
  }

  @Post()
  @ApiOperation({ summary: 'Cria usuário não-admin com senha temporária de 72h exibida uma única vez' })
  criar(@CurrentUser() admin: UsuarioAutenticado, @Body() dto: CriarUsuarioDto) {
    return this.usuarios.criarPeloAdmin(admin, dto);
  }

  @HttpCode(200)
  @Post(':id/reset-senha')
  @ApiOperation({ summary: 'Reseta senha de usuário não-admin gerando senha temporária de 72h e revogando sessões' })
  resetarSenha(@CurrentUser() admin: UsuarioAutenticado, @Param() { id }: IdParam) {
    return this.usuarios.resetarSenhaPeloAdmin(admin, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edita nome, e-mail, perfil ou situação de não-admin; só a troca de nome mantém as sessões dele',
  })
  atualizar(@CurrentUser() admin: UsuarioAutenticado, @Param() { id }: IdParam, @Body() dto: AtualizarUsuarioDto) {
    return this.usuarios.atualizarPeloAdmin(admin, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Exclui usuário não-admin: perde o acesso e sai da lista, mas o nome fica no histórico' })
  excluir(@CurrentUser() admin: UsuarioAutenticado, @Param() { id }: IdParam) {
    return this.usuarios.excluirPeloAdmin(admin, id);
  }

  @HttpCode(200)
  @Post(':id/reset-mfa')
  @ApiOperation({ summary: 'Remove o segundo fator de usuário não-admin que perdeu o autenticador' })
  resetarMfa(@CurrentUser() admin: UsuarioAutenticado, @Param() { id }: IdParam) {
    return this.usuarios.resetarMfaPeloAdmin(admin, id);
  }
}
