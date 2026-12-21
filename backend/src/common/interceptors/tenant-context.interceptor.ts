import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { executarComTenant } from '../../db/tenant-db.service';
import type { RequisicaoAutenticada } from '../../modules/auth/auth.types';

/**
 * Propaga o tenantId autenticado (vindo exclusivamente do token validado pelo JwtAuthGuard)
 * para o AsyncLocalStorage durante toda a execução da requisição e marca respostas autenticadas
 * como privadas/não-cacheáveis para impedir vazamento entre empresas em caches intermediários.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Partial<RequisicaoAutenticada>>();
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return next.handle();
    }
    const res = http.getResponse<Response>();
    res.setHeader('Cache-Control', 'private, no-store');
    res.vary('Authorization');
    res.vary('Cookie');
    return new Observable((subscriber) => executarComTenant(tenantId, () => next.handle().subscribe(subscriber)));
  }
}
