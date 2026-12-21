import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { RequisicaoAutenticada } from '../../modules/auth/auth.types';

/**
 * Rate limit isolado por empresa (tenantId do token) nas rotas autenticadas,
 * mantendo chave por IP nas rotas públicas (login/health).
 */
@Injectable()
export class TenantThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const autenticada = req as Partial<RequisicaoAutenticada>;
    if (autenticada.user?.tenantId) {
      return `tenant:${autenticada.user.tenantId}`;
    }
    return super.getTracker(req);
  }
}
