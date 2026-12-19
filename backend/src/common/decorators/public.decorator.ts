import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Libera uma rota (ou controller inteiro) do login.
 * Por padrão TODA rota exige token; usar somente em login e health.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
