import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config';
import { config, proxy } from '../proxy';
import { montarCabecalhosSeguranca, montarCsp } from './security-headers';

const scriptSrc = (csp: string | null) => csp?.split('; ').find((d) => d.startsWith('script-src'));
const cspFixa = async (url: string) =>
  (await unstable_getResponseFromNextConfig({ url, nextConfig })).headers.get('content-security-policy');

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
  });

  it('só força HTTPS (HSTS) em produção', () => {
    const hsts = (producao: boolean) =>
      montarCabecalhosSeguranca(producao).find((h) => h.key === 'Strict-Transport-Security')?.value;
    expect(hsts(true)).toBe('max-age=31536000');
    expect(hsts(false)).toBeUndefined();
  });
});

describe('CSP com nonce', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('cada pedido recebe um nonce novo, igual no pedido e na resposta, sem unsafe-inline em scripts', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const csps = [1, 2].map(() => {
      const res = proxy(
        new NextRequest('http://localhost/login', {
          headers: { 'content-security-policy': "script-src 'nonce-forjado'" },
        }),
      );
      const csp = res.headers.get('content-security-policy');
      expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(csp);
      return csp;
    });
    for (const csp of csps) {
      expect(scriptSrc(csp)).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'$/);
    }
    expect(csps[0]).not.toBe(csps[1]);
  });

  it('sem nonce, a CSP fixa de produção não libera script inline', () => {
    expect(scriptSrc(montarCsp(true))).toBe("script-src 'self'");
  });

  it('modo dev continua com unsafe-inline e unsafe-eval, sem nonce que os anule', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const csp = proxy(new NextRequest('http://localhost/login')).headers.get('content-security-policy');
    expect(scriptSrc(csp)).toBe("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });

  it.each([
    '/api/proxy/cacambas',
    '/_next/static/chunks/a.js',
    '/brand/yard-flow-simbolo.svg',
    '/images/hero-patio.webp',
    '/icones/icone-192.png',
    '/icon.svg',
    '/manifest.webmanifest',
  ])('%s fica fora do proxy e recebe só a CSP fixa', async (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false);
    expect(await cspFixa(url)).toContain("default-src 'self'");
  });

  it.each(['/', '/login', '/dashboard', '/nao-existe', '/apilar', '/imagens', '/icon.svg/x'])(
    '%s passa pelo proxy e não recebe a CSP fixa junto',
    async (url) => {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
      expect(await cspFixa(url)).toBeNull();
      const { headers } = await unstable_getResponseFromNextConfig({ url, nextConfig });
      expect(headers.get('x-frame-options')).toBe('DENY');
    },
  );
});
