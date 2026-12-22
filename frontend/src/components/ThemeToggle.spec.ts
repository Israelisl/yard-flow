import { afterEach, expect, it, vi } from 'vitest';
import { montar } from '@/test-utils/montar';
import { ThemeToggle } from './ThemeToggle';

afterEach(() => vi.unstubAllGlobals());

it('funciona com o armazenamento do navegador bloqueado', async () => {
  const setAttribute = vi.fn();
  vi.stubGlobal('document', { documentElement: { setAttribute } });
  vi.stubGlobal('window', {
    get localStorage() {
      throw new DOMException('bloqueado', 'SecurityError');
    },
    matchMedia: () => ({ matches: true }),
  });
  const tela = montar(ThemeToggle);
  await tela.assentar();
  const botao = (rotulo: string) => tela.achar((el) => el.props['aria-label'] === rotulo);
  expect(botao('Tema escuro').props['aria-pressed']).toBe(true);
  (botao('Tema claro').props.onClick as () => void)();
  await tela.assentar();
  expect(botao('Tema claro').props['aria-pressed']).toBe(true);
  expect(setAttribute).toHaveBeenLastCalledWith('data-theme', 'light');
});
