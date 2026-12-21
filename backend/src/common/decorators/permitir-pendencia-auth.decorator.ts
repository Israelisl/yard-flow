import { SetMetadata } from '@nestjs/common';

export type PendenciaAuth = 'TROCA_SENHA' | 'MFA';

export const PERMITIR_PENDENCIA_AUTH_KEY = 'permitirPendenciaAuth';

export const PermitirPendenciaAuth = (...pendencias: PendenciaAuth[]) =>
  SetMetadata(PERMITIR_PENDENCIA_AUTH_KEY, pendencias);
