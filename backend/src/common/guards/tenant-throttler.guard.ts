import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { chaveTentativaLogin, dispositivoConhecido } from '../../modules/auth/dispositivo-login';
import type { RequisicaoAutenticada } from '../../modules/auth/auth.types';

/**
 * Rate limit por usuário da empresa nas rotas autenticadas (um usuário não consome a cota dos colegas),
 * mantendo chave por IP nas rotas públicas (login/health).
 */
export function chaveThrottleEmpresa(req: Record<string, unknown>): string {
  const { user, ip } = req as Partial<RequisicaoAutenticada>;
  return user?.tenantId ? `tenant:${user.tenantId}` : `ip:${ip ?? 'desconhecido'}`;
}

@Injectable()
export class TenantThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const autenticada = req as Partial<RequisicaoAutenticada>;
    if (autenticada.user?.tenantId) {
      return `tenant:${autenticada.user.tenantId}:usuario:${autenticada.user.id}`;
    }
    // login de navegador conhecido tem cota própria: quem esgota a do IP não barra os colegas da mesma rede
    const corpo = autenticada.body as Record<string, unknown> | undefined;
    if (typeof corpo?.codigoEmpresa === 'string' && typeof corpo.email === 'string') {
      const id = dispositivoConhecido(corpo.dispositivo, chaveTentativaLogin(corpo.codigoEmpresa, corpo.email));
      if (id) return `dispositivo:${id}`;
    }
    return super.getTracker(req);
  }
}
