import { SetMetadata } from '@nestjs/common';
import type { PerfilUsuario } from '../../modules/auth/auth.types';

export const PERFIS_KEY = 'perfis';

export const Perfis = (...perfis: PerfilUsuario[]) => SetMetadata(PERFIS_KEY, perfis);
