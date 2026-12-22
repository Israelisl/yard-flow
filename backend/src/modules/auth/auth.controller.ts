import { Body, Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PermitirPendenciaAuth } from '../../common/decorators/permitir-pendencia-auth.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { UsuarioAutenticado } from './auth.types';
import { LoginResponseDto, UsuarioResponseDto } from './dto/auth-response.dto';
import { EsqueciSenhaDto, LoginDto } from './dto/login.dto';
import { CodigoTotpDto, ReautenticarDto, RecuperarMfaDto } from './dto/mfa.dto';
import { TrocarSenhaDto } from './dto/trocar-senha.dto';

/** Teto de custo do bcrypt por IP; as falhas têm limite próprio de 5 por minuto no AuthService,
 * para a troca de turno atrás de um mesmo IP não ser barrada por logins corretos. */
const LIMITE_LOGIN = { default: { limit: 30, ttl: 60_000 } };
/** 5 tentativas por minuto por usuário na troca de senha */
const LIMITE_SENHA = { default: { limit: 5, ttl: 60_000 } };
/** Pedidos de nova senha por IP */
const LIMITE_ESQUECI_SENHA = { default: { limit: 5, ttl: 60_000 } };
/** Acima do bloqueio por falhas do usuário, que é persistido e atua primeiro */
const LIMITE_MFA = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(LIMITE_LOGIN)
  @HttpCode(200)
  @Post('login')
  @ApiOperation({ summary: 'Entra no sistema e devolve o token de acesso' })
  login(@Body() dto: LoginDto, @Ip() ip: string): Promise<LoginResponseDto> {
    return this.auth.login(dto.codigoEmpresa, dto.email, dto.senha, ip, dto.dispositivo);
  }

  @Public()
  @Throttle(LIMITE_ESQUECI_SENHA)
  @HttpCode(200)
  @Post('esqueci-senha')
  @ApiOperation({
    summary: 'Pede uma senha nova ao administrador (ou ao suporte, se a conta for de administrador)',
    description: 'A resposta é sempre a mesma, exista a conta ou não. Não muda a senha nem encerra sessões.',
  })
  esqueciSenha(@Body() dto: EsqueciSenhaDto) {
    return this.auth.pedirResetDeSenha(dto.codigoEmpresa, dto.email);
  }

  @PermitirPendenciaAuth('TROCA_SENHA', 'MFA')
  @Get('me')
  @ApiOperation({ summary: 'Dados do usuário logado' })
  me(@CurrentUser() usuario: UsuarioAutenticado): UsuarioResponseDto {
    return {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
      empresa: usuario.empresa,
      trocaSenhaObrigatoria: usuario.trocaSenhaObrigatoria,
      mfaAtivo: usuario.mfaAtivo,
      mfaPendente: usuario.mfaPendente,
    };
  }

  @PermitirPendenciaAuth('TROCA_SENHA', 'MFA')
  @HttpCode(200)
  @Post('logout')
  @ApiOperation({ summary: 'Revoga a sessão atual no servidor' })
  logout(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.auth.logout(usuario);
  }

  @PermitirPendenciaAuth('TROCA_SENHA', 'MFA')
  @Throttle(LIMITE_SENHA)
  @HttpCode(200)
  @Post('trocar-senha')
  @ApiOperation({
    summary: 'Troca a senha do usuário logado',
    description: 'As sessões antigas são revogadas no servidor; a resposta traz uma sessão nova.',
  })
  trocarSenha(
    @CurrentUser() usuario: UsuarioAutenticado,
    @Body() dto: TrocarSenhaDto,
    @Ip() ip: string,
  ): Promise<LoginResponseDto> {
    return this.auth.trocarSenha(usuario, dto.senhaAtual, dto.novaSenha, ip);
  }

  @PermitirPendenciaAuth('MFA')
  @HttpCode(200)
  @Post('mfa/iniciar')
  @ApiOperation({ summary: 'Inicia cadastro de MFA (TOTP) gerando segredo e URI otpauth' })
  iniciarMfa(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.auth.iniciarMfa(usuario);
  }

  @PermitirPendenciaAuth('MFA')
  @Throttle(LIMITE_MFA)
  @HttpCode(200)
  @Post('mfa/confirmar')
  @ApiOperation({ summary: 'Confirma cadastro de MFA com código TOTP e gera códigos de recuperação' })
  confirmarMfa(@CurrentUser() usuario: UsuarioAutenticado, @Body() dto: CodigoTotpDto) {
    return this.auth.confirmarMfa(usuario, dto.codigo);
  }

  @PermitirPendenciaAuth('MFA')
  @Throttle(LIMITE_MFA)
  @HttpCode(200)
  @Post('mfa/verificar')
  @ApiOperation({ summary: 'Verifica o segundo fator TOTP na sessão atual' })
  verificarMfa(@CurrentUser() usuario: UsuarioAutenticado, @Body() dto: CodigoTotpDto) {
    return this.auth.verificarMfa(usuario, dto.codigo);
  }

  @PermitirPendenciaAuth('MFA')
  @Throttle(LIMITE_MFA)
  @HttpCode(200)
  @Post('mfa/recuperar')
  @ApiOperation({ summary: 'Verifica o segundo fator com código de recuperação de uso único' })
  recuperarMfa(@CurrentUser() usuario: UsuarioAutenticado, @Body() dto: RecuperarMfaDto) {
    return this.auth.recuperarMfa(usuario, dto.codigoRecuperacao);
  }

  @Throttle(LIMITE_MFA)
  @HttpCode(200)
  @Post('reautenticar')
  @ApiOperation({ summary: 'Confirma senha (e TOTP se ativo) para liberar ações sensíveis por 5 minutos' })
  reautenticar(@CurrentUser() usuario: UsuarioAutenticado, @Body() dto: ReautenticarDto) {
    return this.auth.reautenticar(usuario, dto.senha, dto.codigoTotp);
  }

  @HttpCode(200)
  @Post('mfa/reconfigurar')
  @ApiOperation({ summary: 'Reconfigura MFA exigindo reautenticação recente e revogando outras sessões' })
  reconfigurarMfa(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.auth.reconfigurarMfa(usuario);
  }
}
