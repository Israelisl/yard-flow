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
  expect(tela.html()).toMatch(/href="\/cacambas\?subcontratadaId=3"[^>]*>Ver caçambas</);
});

it('mostra 3 unidades externas e abre as demais em "Ver todas"', async () => {
  const unidades = [1, 2, 3, 4].map((id) => ({
    id,
    nome: `Unidade ${id}`,
    total: 1,
    materiais: [{ material: 'Material 1', quantidade: 1, cacambas: ['R001'] }],
  }));
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 2, nome: 'Auditor', perfil: 'AUDITOR' } },
    'GET /dashboard/resumo': { total: 0, porStatus: {}, bloqueadas: 0, porLocal: [], porSubcontratada: [] },
    'GET /dashboard/subcontratadas': { subcontratadas: unidades },
    'GET /dashboard/paradas': { dias: 15, total: 0, itens: [] },
    'GET /dashboard/pendencias-operacionais': { coletasProgramadas: { total: 0 }, coletadasSemNfVenda: { total: 0 } },
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(DashboardPage);
  await tela.assentar();
  expect(tela.html()).toContain('1 caçamba<');
  expect(tela.html()).not.toContain('Unidade 4');
  expect(tela.html()).not.toContain('Editar unidade');
  const verTodas = tela.achar((el) => el.type === 'button' && el.props['aria-expanded'] === false);
  (verTodas.props.onClick as () => void)();
  await tela.assentar();
  expect(tela.html()).toContain('Unidade 4');
});

it('caçambas paradas ficam recolhidas, com as 5 mais antigas e o resto em "Ver todas"', async () => {
  const itens = [1, 2, 3, 4, 5, 6].map((n) => ({
    numero: `R00${n}`,
    statusCarga: 'VAZIA',
    local: 'Pátio',
    unidadeExterna: null,
    material: null,
    ultimaAtualizacao: '2026-11-12T12:00:00.000Z',
  }));
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 2, nome: 'Auditor', perfil: 'AUDITOR' } },
    'GET /dashboard/resumo': { total: 0, porStatus: {}, bloqueadas: 0, porLocal: [], porSubcontratada: [] },
    'GET /dashboard/subcontratadas': { subcontratadas: [] },
    'GET /dashboard/paradas': { dias: 15, total: 130, itens },
    'GET /dashboard/pendencias-operacionais': { coletasProgramadas: { total: 0 }, coletadasSemNfVenda: { total: 0 } },
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(DashboardPage);
  await tela.assentar();
  expect(tela.html()).toMatch(/<details class="linha-abrivel"><summary>.*Há mais de.*15.*dias.*130 caçambas/);
  expect(tela.html()).toContain('R005');
  expect(tela.html()).not.toContain('R006');
  await tela.clicar('Ver todas (6)');
  expect(tela.html()).toContain('R006');
  expect(tela.html()).toMatch(/Mostrando as.*6.*paradas há mais tempo, de.*130/);
});
