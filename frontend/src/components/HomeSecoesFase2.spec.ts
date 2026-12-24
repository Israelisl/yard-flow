import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ResumoOperacaoAnimado } from './ResumoOperacaoAnimado';
import { SecaoConviteFinal } from './SecaoConviteFinal';
import { SecaoOQueImpede } from './SecaoOQueImpede';
import { SecaoPainelPorDentro } from './SecaoPainelPorDentro';
import { SecaoPerfis } from './SecaoPerfis';
import { SecaoRastreabilidade } from './SecaoRastreabilidade';

describe('Seções da Fase 2 da página inicial (render)', () => {
  it('ResumoOperacaoAnimado renderiza os 4 indicadores numéricos', () => {
    const html = renderToStaticMarkup(
      createElement(ResumoOperacaoAnimado, {
        indicadores: { total: 107, vazias: 14, cheias: 6, bloqueadas: 2 },
      }),
    );
    expect(html).toContain('Total de caçambas');
    expect(html).toContain('107');
    expect(html).toContain('14');
    expect(html).toContain('6');
    expect(html).toContain('2');
  });

  it('SecaoOQueImpede renderiza 6 linhas expansíveis com selo de estado', () => {
    const html = renderToStaticMarkup(createElement(SecaoOQueImpede));
    const botoes = html.match(/class="impede-trigger"/g) ?? [];
    expect(botoes).toHaveLength(6);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('CONFERÊNCIA');
    expect(html).toContain('IMUTÁVEL');
  });

  it('SecaoPerfis renderiza os 4 perfis empilhados alternando os lados com fotos e texto antes da foto no HTML', () => {
    const html = renderToStaticMarkup(createElement(SecaoPerfis));
    expect(html).toContain('ADMIN');
    expect(html).toContain('CONTROLE');
    expect(html).toContain('LOGISTICA');
    expect(html).toContain('AUDITOR');
    expect(html).toContain('perfil-linha-invertida');
    expect(html).toContain('/images/perfil-admin.webp');
    expect(html).toContain('/images/perfil-controle.webp');
    expect(html).toContain('/images/perfil-logistica.webp');
    expect(html).toContain('/images/perfil-auditor.webp');
    expect(html).toContain('width="1200"');
    expect(html).toContain('height="750"');

    const posTextoControle = html.indexOf('Controle e balança');
    const posFotoControle = html.indexOf('/images/perfil-controle.webp');
    expect(posTextoControle).toBeGreaterThan(-1);
    expect(posFotoControle).toBeGreaterThan(posTextoControle);
  });

  it('SecaoRastreabilidade renderiza linha do tempo vertical da caçamba de exemplo', () => {
    const html = renderToStaticMarkup(createElement(SecaoRastreabilidade));
    expect(html).toContain('R014');
    expect(html).toContain('Bloqueio automático por divergência');
    expect(html).toContain('Correção de NF pelo Controle');
  });

  it('SecaoPainelPorDentro renderiza print do dashboard com width, height e alt', () => {
    const html = renderToStaticMarkup(createElement(SecaoPainelPorDentro));
    expect(html).toContain('/images/print-dashboard-painel.webp');
    expect(html).toContain('width="1344"');
    expect(html).toContain('height="756"');
    expect(html).toContain('alt="');
  });

  it('SecaoConviteFinal renderiza CTA sem detalhes técnicos de segurança', () => {
    const html = renderToStaticMarkup(createElement(SecaoConviteFinal, { autenticado: false }));
    expect(html).toContain('Acessar painel');
    expect(html).toContain('href="/login"');
    expect(html).not.toMatch(/RLS|bcrypt|AES|PostgreSQL|HttpOnly/i);
  });

  it('a home credita a foto do tablet, como a licença gratuita exige', () => {
    const home = readFileSync(resolve(__dirname, '../app/page.tsx'), 'utf8');
    expect(home).toMatch(/href="https:\/\/www\.magnific\.com"[^>]*>\s*Designed by Magnific/);
  });
});
