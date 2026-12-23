import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import PrivacidadePage, { dynamic as privacidadeDinamica } from '@/app/privacidade/page';
import TermosPage, { dynamic as termosDinamica } from '@/app/termos/page';
import {
  NOME_COOKIE_DISPOSITIVO_DEV,
  NOME_COOKIE_DISPOSITIVO_HOST,
  NOME_COOKIE_SESSAO_DEV,
  NOME_COOKIE_SESSAO_HOST,
} from './api-client';
import { REGISTRO_COOKIES_E_STORAGE } from './registro-cookies-storage';

function listarArquivosProducao(dir: string): string[] {
  const saida: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const caminho = join(dir, entrada);
    if (statSync(caminho).isDirectory()) {
      saida.push(...listarArquivosProducao(caminho));
    } else if (/\.(ts|tsx)$/.test(entrada) && !entrada.endsWith('.spec.ts') && !entrada.endsWith('.spec.tsx')) {
      saida.push(caminho);
    }
  }
  return saida;
}

function extrairConstantesString(conteudo: string): Record<string, string> {
  const mapa: Record<string, string> = {};
  const regex = /\bconst\s+([A-Za-z0-9_]+)\s*=\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(conteudo)) !== null) {
    mapa[m[1]] = m[2];
  }
  return mapa;
}

describe('Inventário de cookies/storage e páginas legais (/privacidade e /termos)', () => {
  it('falha se o código gravar cookie ou chave de storage fora do registro da página de privacidade', () => {
    const chavesCookiesRegistradas = new Set(
      REGISTRO_COOKIES_E_STORAGE.filter((i) => i.tipo === 'cookie').map((i) => i.chave),
    );
    const chavesStorageRegistradas = new Set(
      REGISTRO_COOKIES_E_STORAGE.filter((i) => i.tipo === 'localStorage').map((i) => i.chave),
    );

    expect(chavesCookiesRegistradas.has(NOME_COOKIE_SESSAO_HOST)).toBe(true);
    expect(chavesCookiesRegistradas.has(NOME_COOKIE_SESSAO_DEV)).toBe(true);
    expect(chavesCookiesRegistradas.has(NOME_COOKIE_DISPOSITIVO_HOST)).toBe(true);
    expect(chavesCookiesRegistradas.has(NOME_COOKIE_DISPOSITIVO_DEV)).toBe(true);

    const arquivos = listarArquivosProducao(join(process.cwd(), 'src'));

    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      const constantes = extrairConstantesString(conteudo);

      // Bloqueia qualquer uso de document.cookie ou sessionStorage não declarado
      expect(conteudo, `document.cookie não declarado em ${arquivo}`).not.toContain('document.cookie');
      expect(conteudo, `sessionStorage não declarado em ${arquivo}`).not.toContain('sessionStorage');

      // Valida toda escrita em localStorage.setItem(...)
      const regexStorage = /localStorage\.setItem\(\s*(['"]([^'"]+)['"]|([A-Za-z0-9_]+))/g;
      let mStorage: RegExpExecArray | null;
      while ((mStorage = regexStorage.exec(conteudo)) !== null) {
        const chave = mStorage[2] ?? constantes[mStorage[3]];
        expect(chave, `Chave dinâmica não resolvida em localStorage.setItem no arquivo ${arquivo}`).toBeTruthy();
        expect(
          chavesStorageRegistradas.has(chave),
          `Chave localStorage "${chave}" em ${arquivo} não está registrada em REGISTRO_COOKIES_E_STORAGE`,
        ).toBe(true);
      }

      // Valida toda escrita em cookies.set(...)
      const regexCookie = /\.cookies\.set\(\s*([^,]+),/g;
      let mCookie: RegExpExecArray | null;
      while ((mCookie = regexCookie.exec(conteudo)) !== null) {
        const expr = mCookie[1].trim();
        if (['nomeCookieSessao()', 'nomeCookie', 'nomeCookieDispositivo()'].includes(expr)) continue;
        const literal = expr.match(/^['"]([^'"]+)['"]$/)?.[1] ?? constantes[expr];
        expect(
          literal && chavesCookiesRegistradas.has(literal),
          `Cookie "${expr}" em ${arquivo} não está registrado em REGISTRO_COOKIES_E_STORAGE`,
        ).toBe(true);
      }
    }
  });

  it('página /privacidade renderiza minuta, retenções, registro de cookies e omite detalhes técnicos de segurança', () => {
    const html = renderToStaticMarkup(createElement(PrivacidadePage));
    expect(html).toContain('Minuta sujeita a revisão jurídica');
    // sem número: nenhum código apaga log por prazo
    expect(html).toContain('Logs operacionais');
    expect(html).not.toContain('90 dias');
    // sem número: a limpeza de backup depende do agendamento de cada servidor, então a página não promete prazo
    expect(html).toContain('prazo de guarda é combinado em contrato');
    expect(html).not.toContain('14 dias');
    expect(html).toContain('art. 18');
    expect(html).toContain('art. 48');
    for (const item of REGISTRO_COOKIES_E_STORAGE) {
      expect(html).toContain(item.chave);
    }
    expect(html).not.toMatch(/PostgreSQL|bcrypt|AES-256|HttpOnly|FORCE RLS|Drizzle/i);
  });

  it('página /termos renderiza minuta, escopo de pesagem/NF e placeholders de lei e foro', () => {
    const html = renderToStaticMarkup(createElement(TermosPage));
    expect(html).toContain('Minuta sujeita a revisão jurídica');
    expect(html).toContain('apenas registra os dados de pesagem e de nota fiscal');
    expect(html).toContain('[DEFINIR EM FORO_COMARCA]');
  });

  it('contato e foro vêm do ambiente a cada acesso, e o compose de produção os exige', () => {
    vi.stubEnv('CONTATO_PRIVACIDADE_EMAIL', 'privacidade@exemplo.local');
    vi.stubEnv('FORO_COMARCA', 'Cidade Exemplo/UF');
    expect(renderToStaticMarkup(createElement(PrivacidadePage))).toContain('privacidade@exemplo.local');
    expect(renderToStaticMarkup(createElement(TermosPage))).toContain('Cidade Exemplo/UF');
    vi.unstubAllEnvs();
    expect([privacidadeDinamica, termosDinamica]).toEqual(['force-dynamic', 'force-dynamic']);
    const compose = readFileSync(join(import.meta.dirname, '../../../docker-compose.prod.yml'), 'utf8');
    for (const nome of ['CONTATO_PRIVACIDADE_EMAIL', 'FORO_COMARCA']) expect(compose).toContain(`\${${nome}:?`);
  });
});
