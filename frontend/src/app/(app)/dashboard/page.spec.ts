import { afterEach, expect, it, vi } from 'vitest';
import { montar, simularApi } from '@/test-utils/montar';
import DashboardPage from './page';

afterEach(() => vi.unstubAllGlobals());

it('os atalhos do painel abrem a lista já filtrada', async () => {
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 1, nome: 'Admin Demo', perfil: 'ADMIN' } },
    'GET /dashboard/resumo': { total: 0, porStatus: {}, bloqueadas: 0, porLocal: [], porSubcontratada: [] },
    'GET /dashboard/subcontratadas': { subcontratadas: [{ id: 3, nome: 'Unidade A', total: 1, materiais: [] }] },
    'GET /dashboard/paradas': { dias: 15, total: 0, itens: [] },
    'GET /dashboard/pendencias-operacionais': { coletasProgramadas: { total: 0 }, coletadasSemNfVenda: { total: 10 } },
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(DashboardPage);
  await tela.assentar();
  expect(tela.html()).toMatch(/href="\/movimentacoes\?nfPendente=true"[^>]*>.*?NF de venda.*?>10</);
  const menu = tela.achar((el) => el.props.ariaLabel === 'Ações de Unidade A');
  expect(menu.props.itens).toContainEqual({ label: 'Ver caçambas', href: '/cacambas?subcontratadaId=3' });
});
