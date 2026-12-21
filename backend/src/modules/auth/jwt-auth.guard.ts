import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMITIR_PENDENCIA_AUTH_KEY,
  type PendenciaAuth,
} from '../../common/decorators/permitir-pendencia-auth.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { RequisicaoAutenticada } from './auth.types';

/** Guard GLOBAL: toda rota exige sessão válida, e bloqueia rotas comuns quando troca de senha ou MFA está pendente. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const publica = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (publica) return true;

    const req = context.switchToHttp().getRequest<RequisicaoAutenticada>();
    const [tipo, token] = req.headers.authorization?.split(' ') ?? [];
    if (tipo !== 'Bearer' || !token) {
      throw new UnauthorizedException('Faça login para continuar');
    }

    const usuario = await this.auth.validarToken(token, req.ip ?? '');
    req.user = usuario;

    const permitidas =
      this.reflector.getAllAndOverride<PendenciaAuth[]>(PERMITIR_PENDENCIA_AUTH_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    if (usuario.trocaSenhaObrigatoria && !permitidas.includes('TROCA_SENHA')) {
      throw new ForbiddenException({
        message: 'Troca de senha obrigatória antes de acessar o sistema.',
        codigo: 'TROCA_SENHA_OBRIGATORIA',
      });
    }

    if (usuario.mfaPendente && !permitidas.includes('MFA')) {
      throw new ForbiddenException({
        message: 'Verificação de segundo fator (MFA) obrigatória.',
        codigo: 'MFA_OBRIGATORIO',
      });
    }

    return true;
  }
}
