export const aparar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

/** Texto da URL para booleano; o que não for true/false segue como veio e cai no `@IsBoolean`. */
export const paraBooleano = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export const TEM_FUSO = /(Z|[+-]\d{2}:\d{2})$/;
