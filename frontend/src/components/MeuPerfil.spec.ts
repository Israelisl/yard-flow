import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MeuPerfil } from './MeuPerfil';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const renderizar = (mfaAtivo: boolean) =>
  renderToStaticMarkup(
    createElement(MeuPerfil, {
      usuario: {
        id: 1,
        nome: 'Pessoa Demo',
        email: 'pessoa@demo.local',
        perfil: mfaAtivo ? 'ADMIN' : 'LOGISTICA',
        empresa: 'Empresa Demo',
        mfaAtivo,
      },
    }),
  );

describe('MeuPerfil', () => {
  it('mostra os dados só para leitura, inclusive para o ADMIN', () => {
    const html = renderizar(true);
    for (const valor of ['Pessoa Demo', 'pessoa@demo.local', 'Empresa Demo', 'ADMIN']) {
      expect(html).toMatch(new RegExp(`<dd[^>]*>${valor}</dd>`));
    }
    // os únicos campos editáveis da tela são os três de senha
    expect(html.match(/<input[^>]* id="[^"]+"/g)).toHaveLength(3);
    expect(html.match(/type="password"/g)).toHaveLength(3);
  });

  it('com autenticador ativo, avisa do código e permite trocar de aparelho', () => {
    const html = renderizar(true);
    expect(html).toContain('>Ativo<');
    expect(html).toContain('Trocar de aparelho');
    expect(html).toContain('será pedido o código do autenticador');
  });

  it('sem autenticador, mostra só a situação', () => {
    const html = renderizar(false);
    expect(html).toContain('Não ativado');
    expect(html).not.toContain('Trocar de aparelho');
    expect(html).not.toContain('será pedido o código do autenticador');
  });
});
