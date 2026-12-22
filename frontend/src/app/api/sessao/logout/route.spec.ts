import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token-de-teste' }) }) }));

afterEach(() => vi.unstubAllGlobals());

const sair = () =>
  POST(
    new NextRequest('http://localhost:3001/api/sessao/logout', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', host: 'localhost:3001', 'sec-fetch-site': 'same-origin' },
    }),
  );

it.each([
  ['a API revoga', async () => new Response(null, { status: 204 }), true],
  ['a sessão já não valia', async () => Response.json({}, { status: 401 }), true],
  ['a API responde erro', async () => Response.json({}, { status: 503 }), false],
  ['a API está fora', async () => Promise.reject(new TypeError('sem rede')), false],
])('quando %s, diz se a sessão foi encerrada e sempre apaga o cookie', async (_nome, api, revogada) => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(api));
  const resposta = await sair();
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual({ ok: true, revogada });
  expect(resposta.headers.get('set-cookie')).toMatch(/yard_flow_session=;.*Max-Age=0/i);
});
