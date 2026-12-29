import { afterEach, describe, expect, it, vi } from 'vitest';
import { chamarProxyCliente, encerrarSessao } from './api-navegador';

describe('envio de lançamentos', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('repete a mesma chave enquanto não há resposta e troca depois de confirmado', async () => {
    const chaves: (string | undefined)[] = [];
    const respostas = [new TypeError('sem rede'), 503, 201, 201];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init: { headers: Record<string, string> }) => {
        chaves.push(init.headers['idempotency-key']);
        const r = respostas.shift();
        if (r instanceof Error) throw r;
        return Response.json({}, { status: r as number });
      }),
    );
    const enviar = () => chamarProxyCliente('/movimentacoes/saida-vazia', { metodo: 'POST', corpo: { cacambaId: 1 } });
    for (let i = 0; i < 4; i++) await enviar();
    expect(chaves[0]).toMatch(/^[\w-]{8,64}$/);
    expect(chaves.slice(1, 3)).toEqual([chaves[0], chaves[0]]);
    expect(chaves[3]).not.toBe(chaves[0]);

    respostas.push(200);
    await chamarProxyCliente('/auth/reautenticar', { metodo: 'POST', corpo: { senha: 'x' } });
    expect(chaves[4]).toBeUndefined();
  });
});

describe('encerrarSessao', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['confirmado', async () => Response.json({ ok: true, revogada: true }), '/login'],
    [
      'sem confirmação da API',
      async () => Response.json({ ok: true, revogada: false }),
      '/login?motivo=saida-incompleta',
    ],
    ['recusado', async () => Response.json({}, { status: 403 }), '/login?motivo=saida-incompleta'],
    ['sem rede', async () => Promise.reject(new TypeError('sem rede')), '/login?motivo=saida-incompleta'],
  ])('%s leva ao login com o aviso certo', async (_nome, api, destino) => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(api));
    await encerrarSessao();
    expect(assign).toHaveBeenCalledExactlyOnceWith(destino);
  });
});

it('sessão expirada no meio do uso leva ao login com o motivo e o retorno', async () => {
  const replace = vi.fn();
  vi.stubGlobal('window', { location: { pathname: '/cacambas', search: '?onde=PATIO', replace } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 401 })));
  await chamarProxyCliente('/cacambas');
  vi.unstubAllGlobals();
  expect(replace).toHaveBeenCalledExactlyOnceWith('/login?retorno=%2Fcacambas%3Fonde%3DPATIO&motivo=expirada');
});
