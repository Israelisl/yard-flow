import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PerfilUsuario } from '@/lib/tipos';
import { montar, simularApi } from '@/test-utils/montar';
import { AppShell } from './AppShell';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllGlobals());

describe('AppShell', () => {
  it('o primeiro link da página pula para o conteúdo', () => {
    const html = renderToStaticMarkup(
      createElement(AppShell, { usuario: { id: 1, nome: 'Pessoa', email: 'p@demo.local', perfil: 'CONTROLE' } }),
    );
    expect(html.match(/<a [^>]*>.*?<\/a>/)?.[0]).toMatch(/href="#conteudo"[^>]*>Ir para o conteúdo/);
    expect(html).toMatch(/<main id="conteudo" tabindex="-1"/i);
  });

  it('mostra o rótulo de perfil escolhido pela empresa', () => {
    const usuario = { id: 1, nome: 'Pessoa', email: 'p@demo.local', perfil: 'CONTROLE' as const };
    expect(renderToStaticMarkup(createElement(AppShell, { usuario, rotuloPerfil: 'Balança' }))).toMatch(
      /class="badge[^>]*>Balança</,
    );
    expect(renderToStaticMarkup(createElement(AppShell, { usuario }))).toMatch(/class="badge[^>]*>CONTROLE</);
  });

  it('sair recarrega a página inteira, para nada do usuário anterior ficar na memória', async () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    vi.stubGlobal('fetch', simularApi({ 'POST /api/sessao/logout': { ok: true, revogada: true } }).fetchFalso);
    const tela = montar(AppShell, { usuario: { id: 1, nome: 'Pessoa', email: 'p@demo.local', perfil: 'CONTROLE' } });
    await tela.clicar('Sair');
    expect(assign).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('mantém os 6 links principais na barra e agrupa Usuários, Configurações e Sair no menu da conta para ADMIN', () => {
    const html = renderToStaticMarkup(
      createElement(
        AppShell,
        {
          usuario: {
            id: 1,
            nome: 'Admin Demo',
            email: 'admin@demo.local',
            perfil: 'ADMIN',
          },
        },
        createElement('div', null, 'Conteúdo'),
      ),
    );

    const navMatch = html.match(/<nav[^>]*aria-label="Navegação principal"[^>]*>([\s\S]*?)<\/nav>/);
    expect(navMatch).not.toBeNull();
    const navHtml = navMatch?.[1] ?? '';
    expect(navHtml).toContain('Início');
    expect(navHtml).toContain('Painel');
    expect(navHtml).toContain('Caçambas');
    expect(navHtml).toContain('Movimentações');
    expect(navHtml).toContain('Programações');
    expect(navHtml).toContain('Consulta');
    expect(navHtml).not.toContain('Cadastros');
    expect(navHtml).not.toContain('Usuários');
    expect(navHtml).not.toContain('Configurações');

    expect(html).toContain('theme-toggle-compacto');
    expect(html).toContain('aria-label="Menu da conta"');

    const menuMatch = html.match(/<div id="menu-conta-painel"[\s\S]*?<\/div><\/div><\/header>/);
    expect(menuMatch).not.toBeNull();
    const menuHtml = menuMatch?.[0] ?? '';
    expect(menuHtml).toMatch(/Admin Demo<\/div><a[^>]*href="\/perfil"[^>]*>Meu perfil<\/a>/);
    expect(menuHtml).toContain('Cadastros');
    expect(menuHtml).toContain('Usuários');
    expect(menuHtml).toContain('Configurações');
    expect(menuHtml).toContain('Sair');

    const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/);
    expect(footerMatch).not.toBeNull();
    const footerHtml = footerMatch?.[0] ?? '';
    const posTextoSuporte = footerHtml.indexOf('Canal de suporte e feedback');
    const posBotaoSuporte = footerHtml.indexOf('Relatar um problema');
    expect(posTextoSuporte).toBeGreaterThan(-1);
    expect(posBotaoSuporte).toBeGreaterThan(posTextoSuporte);
  });

  it('oculta Cadastros, Usuários e Configurações no menu da conta para perfis não ADMIN', () => {
    const html = renderToStaticMarkup(
      createElement(
        AppShell,
        {
          usuario: {
            id: 2,
            nome: 'Operador Logística',
            email: 'logistica@demo.local',
            perfil: 'LOGISTICA',
          },
        },
        createElement('div', null, 'Conteúdo'),
      ),
    );

    const menuMatch = html.match(/<div id="menu-conta-painel"[\s\S]*?<\/div><\/div><\/header>/);
    expect(menuMatch).not.toBeNull();
    const menuHtml = menuMatch?.[0] ?? '';
    expect(menuHtml).toContain('Operador Logística');
    expect(menuHtml.match(/class="conta-menu-item/g)).toHaveLength(2);
    expect(menuHtml).toContain('Meu perfil');
    expect(menuHtml).toContain('Sair');
    expect(menuHtml).not.toContain('Cadastros');
    expect(menuHtml).not.toContain('Usuários');
    expect(menuHtml).not.toContain('Configurações');
    expect(html).toContain('Enviar feedback');
  });

  it('mostra Auditoria no menu do ADMIN e na barra do AUDITOR, e a esconde dos demais', () => {
    const partes = (perfil: PerfilUsuario) => {
      const html = renderToStaticMarkup(
        createElement(AppShell, { usuario: { id: 3, nome: 'Pessoa', email: 'pessoa@demo.local', perfil } }),
      );
      const [barra, menu] = html.split('id="menu-conta-painel"');
      return [barra, menu].map((h) => h.includes('href="/auditoria"'));
    };
    expect(partes('ADMIN')).toEqual([false, true]);
    expect(partes('AUDITOR')).toEqual([true, false]);
    expect(partes('CONTROLE')).toEqual([false, false]);
    expect(partes('LOGISTICA')).toEqual([false, false]);
  });
});
