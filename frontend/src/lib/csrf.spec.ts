import { describe, expect, it } from 'vitest';
import { validarCsrfMutacao } from './csrf';

function criarReq(method: string, headers: Record<string, string>, url = 'https://app.yardflow.exemplo/api/proxy/locais') {
  return {
    method,
    headers: new Headers({ host: 'app.yardflow.exemplo', ...headers }),
    nextUrl: new URL(url),
  };
}

describe('proteção CSRF no BFF', () => {
  const metodosMutacao = ['POST', 'PATCH', 'PUT', 'DELETE'] as const;

  it('permite GET sem Origin/Referer', () => {
    expect(validarCsrfMutacao(criarReq('GET', {})).ok).toBe(true);
  });

  it('recusa POST, PATCH, PUT e DELETE sem Origin e sem Referer', () => {
    for (const metodo of metodosMutacao) {
      expect(validarCsrfMutacao(criarReq(metodo, {})).ok, `${metodo} sem Origin/Referer`).toBe(false);
    }
  });

  it('recusa POST, PATCH, PUT e DELETE com Origin diferente', () => {
    for (const metodo of metodosMutacao) {
      const res = validarCsrfMutacao(criarReq(metodo, { origin: 'https://atacante.exemplo' }));
      expect(res.ok, `${metodo} com Origin cruzado`).toBe(false);
    }
  });

  it('recusa mutações com Sec-Fetch-Site inválido mesmo com Origin aparentemente igual', () => {
    for (const metodo of metodosMutacao) {
      const res = validarCsrfMutacao(
        criarReq(metodo, {
          origin: 'https://app.yardflow.exemplo',
          'sec-fetch-site': 'cross-site',
        }),
      );
      expect(res.ok, `${metodo} com Sec-Fetch-Site cross-site`).toBe(false);
    }
  });

  it('aceita mutações same-origin com Origin ou Referer válidos', () => {
    for (const metodo of metodosMutacao) {
      expect(
        validarCsrfMutacao(
          criarReq(metodo, {
            origin: 'https://app.yardflow.exemplo',
            'sec-fetch-site': 'same-origin',
          }),
        ).ok,
      ).toBe(true);

      expect(
        validarCsrfMutacao(
          criarReq(metodo, {
            referer: 'https://app.yardflow.exemplo/painel',
            'sec-fetch-site': 'same-origin',
          }),
        ).ok,
      ).toBe(true);
    }
  });
});
