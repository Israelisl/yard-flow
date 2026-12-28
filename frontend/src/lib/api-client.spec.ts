import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as sessaoAtual } from '@/app/api/sessao/me/route';
import { POST as entrar } from '@/app/api/sessao/login/route';
import { GET as proxy, POST as proxyEnviar } from '@/app/api/proxy/[...caminho]/route';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  extrairIpCliente,
  NOME_COOKIE_SESSAO_DEV,
  NOME_COOKIE_SESSAO_HOST,
  nomeCookieSessao,
  opcoesCookieSessao,
  sessaoRecusada,
  usarCookieSeguro,
} from './api-client';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token-ficticio' }) }) }));

function listarArquivos(dir: string): string[] {
  const saida: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const caminho = join(dir, entrada);
    if (statSync(caminho).isDirectory()) {
      saida.push(...listarArquivos(caminho));
    } else if (/\.(ts|tsx)$/.test(entrada) && !entrada.endsWith('.spec.ts')) {
      saida.push(caminho);
    }
  }
  return saida;
}

describe('segurança da sessão, cookie __Host-, cabeçalhos anti-cache e variáveis públicas', () => {
  it('usa prefixo __Host- em HTTPS/produção e atributos HttpOnly, Secure, SameSite=lax e Path=/', () => {
    expect(usarCookieSeguro({ NODE_ENV: 'production' })).toBe(true);
    expect(usarCookieSeguro({ NODE_ENV: 'development', COOKIE_SECURE: 'true' })).toBe(true);
    expect(usarCookieSeguro({ NODE_ENV: 'development' })).toBe(false);

    expect(nomeCookieSessao(true)).toBe(NOME_COOKIE_SESSAO_HOST);
    expect(nomeCookieSessao(true).startsWith('__Host-')).toBe(true);
    expect(nomeCookieSessao(false)).toBe(NOME_COOKIE_SESSAO_DEV);

    const prod = opcoesCookieSessao(true);
    expect(prod).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect('domain' in prod).toBe(false);

    expect(opcoesCookieSessao(false)).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('define cabeçalhos privados Cache-Control: private, no-store e Vary: Cookie e extrai IP do cliente', () => {
    expect(CABECALHOS_PRIVADOS).toEqual({
      'cache-control': 'private, no-store',
      vary: 'Cookie',
    });

    const headersReal = new Headers({ 'x-real-ip': '203.0.113.5' });
    expect(extrairIpCliente(headersReal)).toBeUndefined();

    const headersXff = new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' });
    expect(extrairIpCliente(headersXff)).toBe('10.0.0.1');
  });

  it('nenhum arquivo de código expõe segredos em NEXT_PUBLIC_*', () => {
    const arquivos = listarArquivos(join(process.cwd(), 'src'));
    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      expect(conteudo, `NEXT_PUBLIC_ encontrado em ${arquivo}`).not.toMatch(
        /NEXT_PUBLIC_.*(SECRET|TOKEN|KEY|PASSWORD|DATABASE)/i,
      );
    }
  });
});

describe('API fora do ar ou com erro', () => {
  afterEach(() => vi.unstubAllGlobals());

  const semConexao = () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
  const apiResponde = (status: number) =>
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => Response.json({ statusCode: status, message: 'x' }, { status })),
    );
  const requisicao = (caminho: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
    new NextRequest(`http://localhost:3001${caminho}`, init);

  it('falha de conexão vira resposta 503, sem lançar exceção', async () => {
    semConexao();
    expect(await chamarApiServidor('/dashboard/resumo')).toMatchObject({
      ok: false,
      status: 503,
      erro: { codigo: 'API_INDISPONIVEL' },
    });
  });

  it('cookie de sessão corrompido vale como sessão inválida, sem chamar a API', async () => {
    const chamada = vi.fn();
    vi.stubGlobal('fetch', chamada);
    expect(await chamarApiServidor('/auth/me', { token: 'a\r\nX-Injetado: 1' })).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(chamada).not.toHaveBeenCalled();
  });

  it('só 401 e 403 contam como sessão recusada', () => {
    expect([401, 403, 429, 500, 503].filter(sessaoRecusada)).toEqual([401, 403]);
  });

  it('consulta da sessão só apaga o cookie com 401', async () => {
    semConexao();
    const fora = await sessaoAtual(requisicao('/api/sessao/me'));
    expect(fora.status).toBe(503);
    expect(fora.headers.get('set-cookie')).toBeNull();

    apiResponde(429);
    const limitada = await sessaoAtual(requisicao('/api/sessao/me'));
    expect(limitada.status).toBe(429);
    expect(limitada.headers.get('set-cookie')).toBeNull();

    apiResponde(401);
    const expirada = await sessaoAtual(requisicao('/api/sessao/me'));
    expect(expirada.status).toBe(401);
    expect(expirada.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('login não culpa as credenciais quando a API está fora', async () => {
    const tentar = () =>
      entrar(
        requisicao('/api/sessao/login', {
          method: 'POST',
          headers: { origin: 'http://localhost:3001', host: 'localhost:3001', 'content-type': 'application/json' },
          body: JSON.stringify({ codigoEmpresa: 'empresa', email: 'a@exemplo.com', senha: 'senha-ficticia' }),
        }),
      );
    semConexao();
    const fora = await tentar();
    expect(fora.status).toBe(503);
    expect((await fora.json()).message).toContain('indisponível');

    apiResponde(401);
    expect((await (await tentar()).json()).message).toContain('Credenciais inválidas');
  });

  it('login reenvia o comprovante do navegador e guarda o novo só em cookie inacessível a scripts', async () => {
    const chamada = vi
      .fn()
      .mockImplementation(async () => Response.json({ accessToken: 't', usuario: { id: 1 }, dispositivo: 'novo.a.b' }));
    vi.stubGlobal('fetch', chamada);
    const tentar = (cookie: string) =>
      entrar(
        requisicao('/api/sessao/login', {
          method: 'POST',
          headers: { origin: 'http://localhost:3001', host: 'localhost:3001', cookie },
          body: JSON.stringify({ codigoEmpresa: 'empresa', email: 'a@exemplo.com', senha: 'senha-ficticia' }),
        }),
      );
    const resposta = await tentar('yard_flow_dispositivo=antigo.a.b');
    expect(JSON.parse(chamada.mock.calls[0][1].body).dispositivo).toBe('antigo.a.b');
    expect(await resposta.json()).toEqual({ usuario: { id: 1 } });
    const gravado = resposta.headers.getSetCookie().find((c) => c.startsWith('yard_flow_dispositivo='));
    expect(gravado).toMatch(/novo\.a\.b.*HttpOnly/i);

    await tentar(`yard_flow_dispositivo=${'x'.repeat(2001)}`);
    expect(JSON.parse(chamada.mock.calls[1][1].body).dispositivo).toBeUndefined();
  });

  it('corpo acima de 100 KB é recusado sem chegar à API, com ou sem content-length', async () => {
    const chamada = vi.fn().mockImplementation(async () => Response.json({ ok: true }));
    vi.stubGlobal('fetch', chamada);
    const cabecalhos = { origin: 'http://localhost:3001', host: 'localhost:3001', 'content-type': 'application/json' };
    const grande = JSON.stringify({ observacao: 'x'.repeat(200_000) });
    const emPartes = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(grande));
        c.close();
      },
    });
    for (const body of [grande, emPartes]) {
      const req = requisicao('/api/sessao/login', {
        method: 'POST',
        headers: cabecalhos,
        body,
        duplex: 'half',
      } as never);
      expect((await entrar(req)).status).toBe(413);
    }
    const ctx = { params: Promise.resolve({ caminho: ['movimentacoes', 'saida-vazia'] }) };
    const enviar = (body: string) =>
      proxyEnviar(
        requisicao('/api/proxy/movimentacoes/saida-vazia', {
          method: 'POST',
          headers: { ...cabecalhos, 'idempotency-key': 'chave-de-teste' },
          body,
        }),
        ctx,
      );
    expect((await enviar(grande)).status).toBe(413);
    expect(chamada).not.toHaveBeenCalled();

    expect((await enviar('{"cacambaId":1,"observacao":"ação"}')).status).toBe(200);
    expect(chamada.mock.calls[0][1]).toMatchObject({
      body: '{"cacambaId":1,"observacao":"ação"}',
      headers: { 'idempotency-key': 'chave-de-teste' },
    });
  });

  it('exportação recusada mostra o motivo da API', async () => {
    apiResponde(422);
    const resposta = await proxy(requisicao('/api/proxy/relatorios/movimentacoes.xlsx'), {
      params: Promise.resolve({ caminho: ['relatorios', 'movimentacoes.xlsx'] }),
    });
    expect(resposta.status).toBe(422);
    expect((await resposta.json()).message).toBe('x');
  });

  it('proxy devolve 503 na consulta e na exportação', async () => {
    semConexao();
    for (const caminho of [['cacambas'], ['relatorios', 'cacambas.xlsx']]) {
      const resposta = await proxy(requisicao(`/api/proxy/${caminho.join('/')}`), {
        params: Promise.resolve({ caminho }),
      });
      expect(resposta.status, caminho.join('/')).toBe(503);
    }
  });
});
