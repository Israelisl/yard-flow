import { describe, expect, it } from 'vitest';
import { montarCabecalhosSeguranca, montarCsp } from './security-headers';

describe('security-headers', () => {
  it('CSP em produção não permite unsafe-eval e bloqueia framing e objetos', () => {
    const csp = montarCsp(true);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("connect-src 'self'");
  });

  it('devolve X-Frame-Options DENY, nosniff e Referrer-Policy restrita', () => {
    const mapa = new Map(montarCabecalhosSeguranca(true).map((h) => [h.key, h.value]));
    expect(mapa.get('X-Frame-Options')).toBe('DENY');
    expect(mapa.get('X-Content-Type-Options')).toBe('nosniff');
    expect(mapa.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(mapa.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('só força HTTPS (HSTS) em produção', () => {
    const hsts = (producao: boolean) =>
      montarCabecalhosSeguranca(producao).find((h) => h.key === 'Strict-Transport-Security')?.value;
    expect(hsts(true)).toBe('max-age=31536000');
    expect(hsts(false)).toBeUndefined();
  });
});
