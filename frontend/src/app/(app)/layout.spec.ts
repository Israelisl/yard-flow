import type { ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import AppLayout from './layout';

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'token-de-teste' }) }),
  headers: async () => new Headers(),
}));

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['com configurações', () => Response.json({ rotulosPerfis: { CONTROLE: 'Balança' } }), 'Balança'],
  ['sem configurações, a tela abre com o código do perfil', () => Response.json({}, { status: 503 }), undefined],
])('rótulo do perfil: %s', async (_nome, configuracoes, esperado) => {
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/configuracoes') ? configuracoes() : Response.json({ id: 1, nome: 'Pessoa', perfil: 'CONTROLE' }),
  );
  const tela = (await AppLayout({ children: null })) as ReactElement<{ rotuloPerfil?: string }>;
  expect(tela.props.rotuloPerfil).toBe(esperado);
});
