import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERFIS_KEY } from '../../common/decorators/perfis.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import type { PerfilUsuario, RequisicaoAutenticada } from './auth.types';

const PERFIS_VALIDOS: ReadonlySet<PerfilUsuario> = new Set(['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR']);

@Injectable()
export class PerfisGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const ehPublica = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (ehPublica) return true;

    const req = context.switchToHttp().getRequest<Partial<RequisicaoAutenticada>>();
    const perfil = req.user?.perfil;
    if (!perfil || !PERFIS_VALIDOS.has(perfil)) {
      throw new ForbiddenException('Você não tem permissão para esta operação');
    }

    const perfisPermitidos = this.reflector.getAllAndOverride<PerfilUsuario[]>(PERFIS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!perfisPermitidos || perfisPermitidos.length === 0) return true;

    if (!perfisPermitidos.includes(perfil)) {
      throw new ForbiddenException('Você não tem permissão para esta operação');
    }

    return true;
  }
}
