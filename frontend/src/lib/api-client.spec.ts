import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CABECALHOS_PRIVADOS,
  extrairIpCliente,
  NOME_COOKIE_SESSAO_DEV,
  NOME_COOKIE_SESSAO_HOST,
  nomeCookieSessao,
  opcoesCookieSessao,
  usarCookieSeguro,
} from './api-client';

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
    expect(extrairIpCliente(headersReal)).toBe('203.0.113.5');

    const headersXff = new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' });
    expect(extrairIpCliente(headersXff)).toBe('198.51.100.7');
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
