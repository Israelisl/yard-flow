import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as esqueciSenha } from './esqueci-senha/route';
import { POST as trocarSenha } from './trocar-senha/route';

afterEach(() => vi.unstubAllGlobals());

const ORIGEM = 'http://localhost:3001';

function pedido(rota: string, corpo: unknown, cabecalhos: Record<string, string> = {}) {
  return new NextRequest(`${ORIGEM}/api/sessao/${rota}`, {
    method: 'POST',
    headers: { origin: ORIGEM, cookie: 'yard_flow_session=token-antigo', ...cabecalhos },
    body: JSON.stringify(corpo),
  });
}

function simularBackend(status: number, corpo: unknown) {
  const api = vi.fn().mockResolvedValue(Response.json(corpo, { status }));
  vi.stubGlobal('fetch', api);
  return api;
}

const enviado = (api: ReturnType<typeof vi.fn>) => {
  const [url, init] = api.mock.calls[0] as [string, RequestInit];
  return { url: String(url), corpo: JSON.parse(String(init.body)) as unknown };
};

const TROCA = { senhaAtual: 'senha-atual-1', novaSenha: 'senha-nova-22' };
const PEDIDO = { codigoEmpresa: 'demo', email: 'p@demo.exemplo' };

describe.each([
  ['trocar-senha', trocarSenha, TROCA],
  ['esqueci-senha', esqueciSenha, PEDIDO],
])('%s', (rota, POST, valido) => {
  it.each([
    ['outra origem', valido, { origin: 'https://outro.exemplo' }, 403],
    ['campo faltando', {}, {}, 400],
    ['corpo grande demais', { ...valido, extra: 'x'.repeat(2_000_000) }, {}, 413],
  ])('%s: recusa sem chamar a API', async (_nome, corpo, cabecalhos, status) => {
    const api = simularBackend(200, {});
    expect((await POST(pedido(rota, corpo, cabecalhos as Record<string, string>))).status).toBe(status);
    expect(api).not.toHaveBeenCalled();
  });
});

describe('trocar-senha', () => {
  it('sem sessão, recusa sem chamar a API', async () => {
    const api = simularBackend(200, {});
    expect((await trocarSenha(pedido('trocar-senha', TROCA, { cookie: '' }))).status).toBe(401);
    expect(api).not.toHaveBeenCalled();
  });

  it('troca o cookie pela sessão nova e não devolve o token ao navegador', async () => {
    const api = simularBackend(200, { accessToken: 'token-novo', usuario: { id: 1 } });
    const resposta = await trocarSenha(pedido('trocar-senha', { ...TROCA, perfil: 'ADMIN' }));
    expect(enviado(api)).toEqual({ url: expect.stringContaining('/auth/trocar-senha'), corpo: TROCA });
    expect(await resposta.json()).toEqual({ usuario: { id: 1 } });
    expect(resposta.headers.get('set-cookie')).toMatch(/yard_flow_session=token-novo;.*HttpOnly/i);
  });

  it('senha atual errada mostra o motivo e mantém o cookie', async () => {
    simularBackend(400, { message: ['Senha atual incorreta'] });
    const resposta = await trocarSenha(pedido('trocar-senha', TROCA));
    expect([resposta.status, await resposta.json()]).toEqual([400, { message: 'Senha atual incorreta' }]);
    expect(resposta.headers.get('set-cookie')).toBeNull();
  });
});

describe('esqueci-senha', () => {
  it('envia só os dois campos e repassa a mensagem da API', async () => {
    const api = simularBackend(200, { message: 'Se a conta existir, avisamos o administrador.' });
    const resposta = await esqueciSenha(pedido('esqueci-senha', { ...PEDIDO, perfil: 'ADMIN' }));
    expect(enviado(api)).toEqual({ url: expect.stringContaining('/auth/esqueci-senha'), corpo: PEDIDO });
    expect(await resposta.json()).toEqual({ message: 'Se a conta existir, avisamos o administrador.' });
  });

  it('no limite de pedidos, diz quanto esperar', async () => {
    simularBackend(429, { message: 'ThrottlerException' });
    const resposta = await esqueciSenha(pedido('esqueci-senha', PEDIDO));
    expect([resposta.status, await resposta.json()]).toEqual([
      429,
      { message: 'Muitos pedidos deste endereço. Aguarde 1 minuto e tente de novo.' },
    ]);
  });
});
