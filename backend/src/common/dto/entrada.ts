export const aparar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export const TEM_FUSO = /(Z|[+-]\d{2}:\d{2})$/;
