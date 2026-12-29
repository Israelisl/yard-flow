import { afterEach, expect, it, vi } from 'vitest';
import { conteudoDe, montar } from '@/test-utils/montar';
import CacambasPage from './cacambas/page';
import CadastrosPage from './cadastros/page';
import DashboardPage from './dashboard/page';
import MovimentacoesPage from './movimentacoes/page';
import ProgramacoesPage from './programacoes/page';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['caçambas', conteudoDe(CacambasPage)],
  ['cadastros', CadastrosPage],
  ['painel', DashboardPage],
  ['movimentações', conteudoDe(MovimentacoesPage)],
  ['programações', ProgramacoesPage],
])('%s: sem rede, mostra o aviso em vez de carregar para sempre', async (_nome, pagina) => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sem rede')));
  const tela = montar(pagina);
  await tela.assentar();
  expect(tela.html()).toContain('Sem conexão com o servidor');
});
