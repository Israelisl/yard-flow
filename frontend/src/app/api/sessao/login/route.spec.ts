import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';

afterEach(() => vi.unstubAllGlobals());

const entrar = async (status: number, message: string) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ message }, { status })));
  const resposta = await POST(
    new NextRequest('http://localhost:3001/api/sessao/login', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', host: 'localhost:3001', 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa: 'demo', email: 'p@demo.local', senha: 'x' }),
    }),
  );
  return { status: resposta.status, ...((await resposta.json()) as { message: string }) };
};

it('repassa o tempo de espera do 429, mas não o motivo de outras recusas', async () => {
  const espera = 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  expect(await entrar(429, espera)).toEqual({ status: 429, message: espera });
  const recusa = await entrar(401, 'Usuário inativo.');
  expect(recusa.message).not.toContain('inativo');
});
