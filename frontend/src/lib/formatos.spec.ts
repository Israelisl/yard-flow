import { describe, expect, it, vi } from 'vitest';
import { formatarDataPtBr, formatarDataSomentePtBr, formatarKgPtBr, hojeEmSaoPaulo, lerNumeroPtBr } from './formatos';

describe('datas e pesos', () => {
  it('usa o dia de São Paulo, não o de UTC', () => {
    expect(hojeEmSaoPaulo(new Date('2026-12-22T01:30:00Z'))).toBe('2026-12-21');
    expect(hojeEmSaoPaulo(new Date('2026-12-22T12:00:00Z'))).toBe('2026-12-22');
  });

  it('formata datas ISO YYYY-MM-DD para pt-BR sem deslocamento de fuso', () => {
    expect(formatarDataSomentePtBr('2026-12-21')).toBe('21/12/2026');
    expect(formatarDataSomentePtBr('2026-01-05T00:00:00Z')).toBe('05/01/2026');
  });

  it('mostra data e hora de São Paulo mesmo com o aparelho em outro fuso', () => {
    vi.stubEnv('TZ', 'America/Manaus');
    try {
      expect(new Date('2026-12-26T12:00:00Z').getHours()).toBe(8);
      expect(formatarDataPtBr('2026-12-26T12:00:00Z')).toBe('26/12/2026, 09:00');
      expect(formatarDataSomentePtBr('Sat, 26 Dec 2026 03:30:00 GMT')).toBe('26/12/2026');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('usa hífen simples quando peso está ausente', () => {
    expect(formatarKgPtBr(null)).toBe('-');
    expect(formatarKgPtBr(2450)).toBe('2.450,00 kg');
  });
});

describe('lerNumeroPtBr', () => {
  it.each([
    ['2.400', 2400],
    ['12.430,5', 12430.5],
    ['1.234.567,89', 1234567.89],
    ['2400', 2400],
    ['4,25', 4.25],
    ['5400.00', 5400],
    [' 10 ', 10],
  ])('lê %s', (texto, valor) => expect(lerNumeroPtBr(texto)).toBe(valor));

  it.each(['', 'abc', '2.40.0', '1,234.5', '10,123', '-5', '1e3'])('recusa %j', (texto) =>
    expect(lerNumeroPtBr(texto)).toBeNull(),
  );
});
