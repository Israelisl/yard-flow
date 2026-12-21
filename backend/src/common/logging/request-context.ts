import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_VALIDO = /^[a-zA-Z0-9_-]{8,64}$/;
const requestIdStorage = new AsyncLocalStorage<string>();

export function obterRequestIdAtual(): string | undefined {
  return requestIdStorage.getStore();
}

export function executarComRequestId<T>(requestId: string, fn: () => T): T {
  return requestIdStorage.run(requestId, fn);
}

/**
 * Gera ou propaga um request_id seguro por requisição, devolve no cabeçalho X-Request-Id
 * e mantém o valor disponível em AsyncLocalStorage para logs, auditoria e mensagens de erro.
 */
export function middlewareRequestId(req: Request, res: Response, next: NextFunction) {
  const recebido = req.header('x-request-id')?.trim();
  const requestId = recebido && REQUEST_ID_VALIDO.test(recebido) ? recebido : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  requestIdStorage.run(requestId, () => next());
}
