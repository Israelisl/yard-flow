import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MenuAcoesLinha } from './MenuAcoesLinha';

describe('MenuAcoesLinha', () => {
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
