import { describe, expect, it } from 'vitest';
import { resolverOrigemPublica, validarCsrfMutacao } from './csrf';

const ORIGEM_APP = 'https://app.yardflow.exemplo';

function criarReq(method: string, headers: Record<string, string>) {
  return {
    method,
    headers: new Headers({ host: 'app.yardflow.exemplo', ...headers }),
  };
}

describe('proteção CSRF no BFF com APP_PUBLIC_ORIGIN explícita', () => {
  const metodosMutacao = ['POST', 'PATCH', 'PUT', 'DELETE'] as const;

  it('permite GET sem Origin/Referer', () => {
    expect(validarCsrfMutacao(criarReq('GET', {}), ORIGEM_APP).ok).toBe(true);
  });

  it('recusa POST, PATCH, PUT e DELETE sem Origin e sem Referer', () => {
    for (const metodo of metodosMutacao) {
      expect(validarCsrfMutacao(criarReq(metodo, {}), ORIGEM_APP).ok, `${metodo} sem Origin/Referer`).toBe(false);
    }
  });

  it('recusa Origin externo mesmo com X-Forwarded-Host e Host forjados iguais ao atacante', () => {
    for (const metodo of metodosMutacao) {
      const res = validarCsrfMutacao(
        criarReq(metodo, {
          origin: 'https://atacante.exemplo',
          host: 'atacante.exemplo',
          'x-forwarded-host': 'atacante.exemplo',
          'x-forwarded-proto': 'https',
        }),
        ORIGEM_APP,
      );
      expect(res.ok, `${metodo} com X-Forwarded-Host forjado`).toBe(false);
    }
  });

  it('recusa Origin: null em mutações', () => {
    for (const metodo of metodosMutacao) {
      const res = validarCsrfMutacao(criarReq(metodo, { origin: 'null' }), ORIGEM_APP);
      expect(res.ok, `${metodo} com Origin null`).toBe(false);
    }
  });

  it('recusa mutações com Sec-Fetch-Site inválido mesmo com Origin igual à variável', () => {
    for (const metodo of metodosMutacao) {
      const res = validarCsrfMutacao(
        criarReq(metodo, {
          origin: ORIGEM_APP,
          'sec-fetch-site': 'cross-site',
        }),
        ORIGEM_APP,
      );
      expect(res.ok, `${metodo} com Sec-Fetch-Site cross-site`).toBe(false);
    }
  });

  it('aceita mutações same-origin com Origin ou Referer iguais a APP_PUBLIC_ORIGIN', () => {
    for (const metodo of metodosMutacao) {
      expect(
        validarCsrfMutacao(
          criarReq(metodo, {
            origin: ORIGEM_APP,
            'sec-fetch-site': 'same-origin',
          }),
          ORIGEM_APP,
        ).ok,
      ).toBe(true);

      expect(
        validarCsrfMutacao(
          criarReq(metodo, {
            referer: `${ORIGEM_APP}/painel`,
            'sec-fetch-site': 'same-origin',
          }),
          ORIGEM_APP,
        ).ok,
      ).toBe(true);
    }
  });

  it('falha no boot em produção sem APP_PUBLIC_ORIGIN ou com URL inválida, e usa fallback em dev', () => {
    expect(() => resolverOrigemPublica({ NODE_ENV: 'production' })).toThrow(/APP_PUBLIC_ORIGIN/);
    expect(() => resolverOrigemPublica({ NODE_ENV: 'production', APP_PUBLIC_ORIGIN: 'nao-e-url' })).toThrow(/URL/);
    expect(() => resolverOrigemPublica({ NODE_ENV: 'production', APP_PUBLIC_ORIGIN: 'ftp://app.exemplo' })).toThrow(
      /http/,
    );
    expect(resolverOrigemPublica({ NODE_ENV: 'production', APP_PUBLIC_ORIGIN: 'https://App.Exemplo/caminho' })).toBe(
      'https://app.exemplo',
    );
    expect(resolverOrigemPublica({ NODE_ENV: 'development' })).toBe('http://localhost:3001');
  });
});
