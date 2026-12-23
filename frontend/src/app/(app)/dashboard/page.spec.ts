import { afterEach, expect, it, vi } from 'vitest';
import { montar, simularApi } from '@/test-utils/montar';
import DashboardPage from './page';

afterEach(() => vi.unstubAllGlobals());

it('o card de NF de venda abre a lista só com as vendas que ele contou', async () => {
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 1, nome: 'Admin Demo', perfil: 'ADMIN' } },
    'GET /dashboard/resumo': { total: 0, porStatus: {}, bloqueadas: 0, porLocal: [], porSubcontratada: [] },
    'GET /dashboard/subcontratadas': { subcontratadas: [] },
    'GET /dashboard/paradas': { dias: 15, total: 0, itens: [] },
    'GET /dashboard/pendencias-operacionais': { coletasProgramadas: { total: 0 }, coletadasSemNfVenda: { total: 10 } },
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(DashboardPage);
  await tela.assentar();
  expect(tela.html()).toMatch(/href="\/movimentacoes\?nfPendente=true"[^>]*>.*?NF de venda.*?>10</);
});
