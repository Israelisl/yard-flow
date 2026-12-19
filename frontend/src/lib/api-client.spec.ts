import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOME_COOKIE_SESSAO, opcoesCookieSessao } from './api-client';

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

describe('segurança da sessão e variáveis públicas', () => {
  it('cookie de sessão usa HttpOnly, SameSite=lax e Secure em produção', () => {
    expect(NOME_COOKIE_SESSAO).toBe('yard_flow_session');
    expect(opcoesCookieSessao(true)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(opcoesCookieSessao(false)).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    });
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
