import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe('tela de login', () => {
  it('envia por POST se o JavaScript não carregar, para a senha nunca ir para a URL', () => {
    const html = renderToStaticMarkup(createElement(LoginPage));
    expect(html).toContain('name="senha"');
    expect(html).toMatch(/<form[^>]*method="post"/i);
  });
});
