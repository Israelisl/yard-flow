import { describe, expect, it } from 'vitest';
import { aparar, TEM_FUSO } from './entrada';

describe('aparar', () => {
  it('tira os espaços das pontas e mantém o resto do texto', () => {
    expect(aparar({ value: '  NF 12345 / 1  ' })).toBe('NF 12345 / 1');
    expect(aparar({ value: '\t texto \n' })).toBe('texto');
  });

  it('trata texto vazio ou só com espaços como não informado', () => {
    expect(aparar({ value: '' })).toBeUndefined();
    expect(aparar({ value: '   ' })).toBeUndefined();
    expect(aparar({ value: ' \t\n ' })).toBeUndefined();
  });

  it('deixa passar o que não é texto, para a validação do campo recusar', () => {
    for (const valor of [123, 0, true, false, null, undefined, { a: 1 }, ['x']]) {
      expect(aparar({ value: valor })).toBe(valor);
    }
  });
});

describe('TEM_FUSO', () => {
  it.each([
    '2026-11-02T11:30:00Z',
    '2026-11-02T08:30:00-03:00',
    '2026-11-02T08:30:00+05:30',
    '2026-11-02T08:30:00.123Z',
  ])('aceita %s', (data) => {
    expect(TEM_FUSO.test(data)).toBe(true);
  });

  it.each(['2026-11-02T08:30:00', '2026-11-02', '2026-11-02T08:30:00-0300', 'Z2026-11-02T08:30:00'])(
    'recusa %s',
    (data) => {
      expect(TEM_FUSO.test(data)).toBe(false);
    },
  );
});
