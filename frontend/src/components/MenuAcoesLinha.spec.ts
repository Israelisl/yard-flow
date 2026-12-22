import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { montar } from '@/test-utils/montar';
import { MenuAcoesLinha } from './MenuAcoesLinha';

afterEach(() => vi.unstubAllGlobals());

describe('MenuAcoesLinha', () => {
  it.each([
    ['cabe embaixo: abre para baixo', { top: 100, bottom: 136 }, { top: '140px' }],
    ['última linha visível: abre para cima', { top: 540, bottom: 576 }, { top: 'auto', bottom: '64px' }],
    ['não cabe em lado nenhum: fica embaixo', { top: 50, bottom: 560 }, { top: '564px' }],
  ])('%s', async (_nome, botao, esperado) => {
    const ouvintes = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal('window', { innerHeight: 600, innerWidth: 800, ...ouvintes });
    vi.stubGlobal('document', ouvintes);
    const tela = montar(MenuAcoesLinha, { ariaLabel: 'Ações', itens: [{ label: 'Editar' }] });
    const gatilho = tela.achar((el) => el.props['aria-label'] === 'Ações');
    const painel = () => tela.achar((el) => el.props.className === 'linha-menu');
    (gatilho.props.ref as { current: unknown }).current = {
      getBoundingClientRect: () => ({ ...botao, right: 780 }),
    };
    // escondido, o painel mede zero: precisa ser medido à mostra
    const no = {
      hidden: true,
      get offsetHeight() {
        return this.hidden ? 0 : 120;
      },
    };
    (painel().props.ref as { current: unknown }).current = no;
    (gatilho.props.onClick as () => void)();
    await tela.assentar();
    const { position: _p, right: _r, ...vertical } = painel().props.style as Record<string, string>;
    expect(vertical).toEqual(esperado);
  });

  it('renderiza botão acessível de 3 pontinhos e itens de ação e link', () => {
    const html = renderToStaticMarkup(
      createElement(MenuAcoesLinha, {
        ariaLabel: 'Ações da unidade externa',
        itens: [
          { label: 'Editar', onClick: () => undefined },
          { label: 'Histórico', href: '/movimentacoes?cacambaId=1' },
          { label: 'Excluir', perigo: true, onClick: () => undefined },
        ],
      }),
    );

    expect(html).toContain('aria-label="Ações da unidade externa"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('Editar');
    expect(html).toContain('Histórico');
    expect(html).toContain('/movimentacoes?cacambaId=1');
    expect(html).toContain('Excluir');
    expect(html).toContain('linha-menu-item-perigo');
  });
});
