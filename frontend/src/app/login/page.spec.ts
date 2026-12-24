import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EsqueciSenhaPage from '../esqueci-senha/page';
import LoginPage from './page';

const busca = vi.hoisted(() => ({ valor: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(busca.valor),
}));

describe('tela de login', () => {
  afterEach(() => {
    busca.valor = '';
  });

  it('o cabeçalho quebra de linha em tela estreita', () => {
    const html = renderToStaticMarkup(createElement(LoginPage));
    expect(html).toMatch(/<section[^>]*><div style="[^"]*flex-wrap:wrap/);
  });

  it('avisa saída não confirmada e sessão terminada, e ignora motivo desconhecido', () => {
    busca.valor = 'motivo=saida-incompleta';
    expect(renderToStaticMarkup(createElement(LoginPage))).toContain('não confirmou o encerramento da sessão');
    busca.valor = 'retorno=%2Fcacambas&motivo=expirada';
    expect(renderToStaticMarkup(createElement(LoginPage))).toContain('Sua sessão terminou');
    busca.valor = 'motivo=constructor';
    expect(renderToStaticMarkup(createElement(LoginPage))).not.toContain('role="status"');
  });

  it('envia por POST se o JavaScript não carregar, para a senha nunca ir para a URL', () => {
    const html = renderToStaticMarkup(createElement(LoginPage));
    expect(html).toContain('name="senha"');
    expect(html).toMatch(/<form[^>]*method="post"/i);
  });

  it('a senha começa escondida e tem o botão de mostrar', () => {
    const html = renderToStaticMarkup(createElement(LoginPage));
    expect(html).toMatch(/<input[^>]*id="senha"[^>]*type="password"|<input[^>]*type="password"[^>]*id="senha"/);
    expect(html).toMatch(/aria-label="Mostrar senha"[^>]*aria-pressed="false"/);
  });

  it('oferece o pedido de nova senha, que também não põe o e-mail na URL', () => {
    expect(renderToStaticMarkup(createElement(LoginPage))).toContain('href="/esqueci-senha"');
    expect(renderToStaticMarkup(createElement(EsqueciSenhaPage))).toMatch(/<form[^>]*method="post"/i);
  });
});
