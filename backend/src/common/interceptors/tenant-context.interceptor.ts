import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { executarComTenant } from '../../db/tenant-db.service';
import type { RequisicaoAutenticada } from '../../modules/auth/auth.types';

/**
 * Propaga o tenantId autenticado (vindo exclusivamente do token validado pelo JwtAuthGuard)
 * para o AsyncLocalStorage durante toda a execução da requisição.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Partial<RequisicaoAutenticada>>();
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return next.handle();
    }
    return new Observable((subscriber) => executarComTenant(tenantId, () => next.handle().subscribe(subscriber)));
  }
}
