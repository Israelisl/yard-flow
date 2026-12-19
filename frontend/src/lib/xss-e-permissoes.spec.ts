import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AlertaOperacao } from '@/components/Estados';
import { podeExecutar } from './tipos';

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

describe('proteção contra XSS e controle de permissões na UI', () => {
  it('escapa payload <script>alert(1)</script> como texto em vez de executar HTML', () => {
    const html = renderToStaticMarkup(
      createElement(AlertaOperacao, {
        tipo: 'danger',
        mensagem: '<script>alert(1)</script>',
        avisos: [{ codigo: 'TESTE', mensagem: '<img src=x onerror=alert(1)>' }],
      }),
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('nenhum arquivo de produção usa dangerouslySetInnerHTML', () => {
    const arquivos = listarArquivos(join(process.cwd(), 'src'));
    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      expect(conteudo, `dangerouslySetInnerHTML encontrado em ${arquivo}`).not.toContain('dangerouslySetInnerHTML');
    }
  });

  it('sincroniza ações visíveis por perfil com o PerfisGuard do backend', () => {
    expect(podeExecutar('CAMPO', 'SAIDA_VAZIA')).toBe(true);
    expect(podeExecutar('CAMPO', 'MOVIMENTACAO_INTERNA')).toBe(true);
    expect(podeExecutar('CAMPO', 'PREENCHER_NF_VENDA')).toBe(false);
    expect(podeExecutar('CAMPO', 'ESTORNO')).toBe(false);

    expect(podeExecutar('BALANCA', 'PREENCHER_NF_VENDA')).toBe(true);
    expect(podeExecutar('BALANCA', 'VENDA_COLETA')).toBe(true);
    expect(podeExecutar('BALANCA', 'ESTORNO')).toBe(false);

    expect(podeExecutar('ADMIN', 'ESTORNO')).toBe(true);
  });
});
