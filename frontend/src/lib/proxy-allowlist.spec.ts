import { describe, expect, it } from 'vitest';
import { sanitizarRetornoLogin, validarCaminhoProxy } from './proxy-allowlist';

describe('proxy-allowlist e proteção anti Open Redirect', () => {
  it('permite rotas da yard-flow-api na allowlist', () => {
    expect(validarCaminhoProxy(['dashboard', 'resumo'])).toBe('/dashboard/resumo');
    expect(validarCaminhoProxy(['cacambas'])).toBe('/cacambas');
    expect(validarCaminhoProxy(['auditoria'])).toBe('/auditoria');
    expect(validarCaminhoProxy(['consulta-ia'])).toBe('/consulta-ia');
    expect(validarCaminhoProxy(['movimentacoes', 'interna'])).toBe('/movimentacoes/interna');
    expect(validarCaminhoProxy(['movimentacoes', '0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55', 'nf-venda'])).toBe(
      '/movimentacoes/0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55/nf-venda',
    );
  });

  it('recusa path traversal, rotas fora da allowlist e caminhos vazios', () => {
    expect(validarCaminhoProxy([])).toBeNull();
    expect(validarCaminhoProxy(['..', 'auth', 'login'])).toBeNull();
    expect(validarCaminhoProxy(['cacambas', '..', 'usuarios'])).toBeNull();
    expect(validarCaminhoProxy(['auth', 'login'])).toBeNull();
    expect(validarCaminhoProxy(['admin'])).toBeNull();
    expect(validarCaminhoProxy(['cacambas', '%2e%2e'])).toBeNull();
  });

  it.each(['.\t.', '.\n.', '.\r.', '\t..', '..\t', '\t', '1?x=1', '1#x', 'a b', 'é'])(
    'recusa segmento %j, que o fetch reescreveria no caminho da API',
    (segmento) => expect(validarCaminhoProxy(['cacambas', segmento, 'auth', 'me'])).toBeNull(),
  );

  it('bloqueia Open Redirect no parâmetro retorno do login', () => {
    expect(sanitizarRetornoLogin('/movimentacoes?cacambaId=1')).toBe('/movimentacoes?cacambaId=1');
    expect(sanitizarRetornoLogin('https://evil.example')).toBe('/dashboard');
    expect(sanitizarRetornoLogin('//evil.example')).toBe('/dashboard');
    expect(sanitizarRetornoLogin('/\\evil.example')).toBe('/dashboard');
    expect(sanitizarRetornoLogin(null)).toBe('/dashboard');
  });

  it.each([
    '//',
    '/\t/example.com',
    '/\n/example.com',
    '/\r/example.com',
    '/.//example.com',
    '/x/..//example.com',
    '/\t\\example.com',
  ])('recusa destino externo disfarçado %j', (retorno) => expect(sanitizarRetornoLogin(retorno)).toBe('/dashboard'));
});
