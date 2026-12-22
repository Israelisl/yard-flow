import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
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
    return super.getTracker(req);
  }
}
