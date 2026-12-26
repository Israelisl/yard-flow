import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AlertaOperacao } from '@/components/Estados';
import { podeExecutar, podeExportar } from './tipos';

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
    expect(podeExecutar('AUDITOR', 'SAIDA_VAZIA')).toBe(false);
    expect(podeExecutar('AUDITOR', 'ESTORNO')).toBe(false);

    expect(podeExecutar('LOGISTICA', 'SAIDA_VAZIA')).toBe(true);
    expect(podeExecutar('LOGISTICA', 'MOVIMENTACAO_INTERNA')).toBe(true);
    expect(podeExecutar('LOGISTICA', 'PREENCHER_NF_VENDA')).toBe(true);
    expect(podeExecutar('LOGISTICA', 'CORRECAO_NF')).toBe(false);
    expect(podeExecutar('LOGISTICA', 'CORRIGIR_NF_VENDA')).toBe(false);
    expect(podeExecutar('LOGISTICA', 'ESTORNO')).toBe(false);

    expect(podeExecutar('CONTROLE', 'CORRECAO_NF')).toBe(true);
    expect(podeExecutar('CONTROLE', 'CORRIGIR_NF_VENDA')).toBe(true);
    expect(podeExecutar('CONTROLE', 'VENDA_COLETA')).toBe(true);
    expect(podeExecutar('CONTROLE', 'ESTORNO')).toBe(true);

    expect(podeExecutar('ADMIN', 'ESTORNO')).toBe(true);

    expect((['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR'] as const).filter(podeExportar)).toEqual([
      'ADMIN',
      'CONTROLE',
      'AUDITOR',
    ]);
  });
});
