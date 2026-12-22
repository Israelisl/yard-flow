import { afterEach, expect, it, vi } from 'vitest';
import AppLayout from './(app)/layout';
import HomePage from './page';
import PrimeiroAcessoPage from './primeiro-acesso/page';

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'token-de-teste' }) }),
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9, 198.51.100.7' }),
}));

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['telas internas', () => AppLayout({ children: null })],
  ['primeiro acesso', () => PrimeiroAcessoPage()],
  ['página inicial', () => HomePage()],
])('%s: a API recebe o IP de quem acessa, não o do servidor web', async (_nome, abrir) => {
  // 503: basta a chamada sair; a resposta não importa aqui
  const fetchFalso = vi.fn().mockImplementation(async () => Response.json({}, { status: 503 }));
  vi.stubGlobal('fetch', fetchFalso);
  await abrir();
  expect(fetchFalso.mock.calls[0][1].headers).toMatchObject({ 'x-forwarded-for': '198.51.100.7' });
});
