import { ValidateIf } from 'class-validator';

/** Campo que pode ser omitido, mas não enviado como null (@IsOptional deixaria o null passar sem validar). */
export const Omitivel = () => ValidateIf((_, valor) => valor !== undefined);
