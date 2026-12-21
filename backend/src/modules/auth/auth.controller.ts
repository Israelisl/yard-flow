import { Body, Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { UsuarioAutenticado } from './auth.types';
import { LoginResponseDto, UsuarioResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { TrocarSenhaDto } from './dto/trocar-senha.dto';

/** 5 tentativas por minuto (por IP) nas rotas que testam senha */
const LIMITE_SENHA = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(LIMITE_SENHA)
  @HttpCode(200)
  @Post('login')
  @ApiOperation({ summary: 'Entra no sistema e devolve o token de acesso' })
  login(@Body() dto: LoginDto, @Ip() ip: string): Promise<LoginResponseDto> {
    return this.auth.login(dto.codigoEmpresa, dto.email, dto.senha, ip);
  }

  @Get('me')
  @ApiOperation({ summary: 'Dados do usuário logado' })
  me(@CurrentUser() usuario: UsuarioAutenticado): UsuarioResponseDto {
    return {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
    };
  }

  @HttpCode(200)
  @Post('logout')
  @ApiOperation({ summary: 'Revoga a sessão atual no servidor' })
  logout(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.auth.logout(usuario);
  }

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
    return this.auth.trocarSenha(usuario.id, dto.senhaAtual, dto.novaSenha, ip);
  }
}
