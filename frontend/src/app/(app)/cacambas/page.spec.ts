import { afterEach, describe, expect, it, vi } from 'vitest';
import { conteudoDe, montar, simularApi } from '@/test-utils/montar';
import CacambasPage from './page';

const busca = vi.hoisted(() => ({ valor: '' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(busca.valor) }));

async function abrirNovaCacamba() {
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 1, nome: 'Admin Demo', perfil: 'ADMIN' } },
    'GET /transportadoras': [{ id: 1, nome: 'Transportadora A' }],
    'GET /locais': [{ id: 2, nome: 'Fora de Operação' }],
    'GET /subcontratadas': [{ id: 3, nome: 'Unidade A' }],
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(conteudoDe(CacambasPage));
  await tela.assentar();
  await tela.clicar('+ Nova caçamba');
  return { tela, envios: api.envios };
}

afterEach(() => {
  busca.valor = '';
  vi.unstubAllGlobals();
});

describe('tara da caçamba', () => {
  async function salvarComTara(tara: string) {
    const { tela, envios } = await abrirNovaCacamba();
    await tela.digitar('cac-numero', 'R020');
    await tela.digitar('cac-prop', '1');
    await tela.digitar('cac-tara', tara);
    await tela.enviar('cac-tara');
    return { tela, envios };
  }

  it('lê ponto como separador de milhar', async () => {
    const { envios } = await salvarComTara('2.400');
    expect(envios[0].corpo).toMatchObject({ taraPadraoKg: 2400 });
  });

  it('recusa tara que não dá para ler', async () => {
    const { tela, envios } = await salvarComTara('2.40.0');
    expect(envios).toEqual([]);
    expect(tela.html()).toContain('tara maior que zero');
  });
});

it('caçamba nova começa sem local, unidade nem proprietário escolhidos', async () => {
  const { tela, envios } = await abrirNovaCacamba();
  expect(tela.porId('cac-prop').props).toMatchObject({ value: '', required: true });
  expect(tela.porId('cac-local').props.value).toBe(''); // vazio é "Padrão de vazias"
  await tela.digitar('cac-onde', 'unidade');
  expect(tela.porId('cac-unidade').props).toMatchObject({ value: '', required: true });
  expect(envios).toEqual([]);
});

describe('filtros por unidade externa e material', () => {
  const r020 = { id: 1, numero: 'R020', statusCarga: 'EM_ENCHIMENTO', subcontratada: { id: 3, nome: 'Unidade A' } };
  const cadastros = {
    'GET /api/sessao/me': { usuario: { id: 2, nome: 'Auditor', perfil: 'AUDITOR' } },
    'GET /subcontratadas': [{ id: 3, nome: 'Unidade A' }],
    'GET /materiais': [{ id: 4, nome: 'Material 2' }],
  };

  async function abrir(rotas: Record<string, unknown>) {
    vi.stubGlobal('fetch', simularApi({ ...cadastros, ...rotas }).fetchFalso);
    const tela = montar(conteudoDe(CacambasPage));
    await tela.assentar();
    return tela;
  }

  it('vinda de uma unidade externa, a lista já abre filtrada por ela', async () => {
    busca.valor = 'subcontratadaId=3';
    const tela = await abrir({ 'GET /cacambas?subcontratadaId=3': [r020] });
    expect(tela.html()).toContain('R020');
    expect(tela.porId('filtro-unidade').props.value).toBe('3');
  });

  it('qualquer perfil combina unidade e material', async () => {
    const tela = await abrir({ 'GET /cacambas?subcontratadaId=3&materialId=4': [r020] });
    await tela.digitar('filtro-unidade', '3');
    await tela.digitar('filtro-material', '4');
    expect(tela.html()).toContain('R020');
  });

  it('escolher o pátio limpa a unidade externa, e o contrário também', async () => {
    const tela = await abrir({});
    await tela.digitar('filtro-unidade', '3');
    await tela.digitar('filtro-onde', 'PATIO');
    expect(tela.porId('filtro-unidade').props.value).toBe('');
    await tela.digitar('filtro-unidade', '3');
    expect(tela.porId('filtro-onde').props.value).toBe('');
  });

  it('voltar a Caçambas pelo menu, sem filtro na URL, limpa a unidade', async () => {
    busca.valor = 'subcontratadaId=3';
    const tela = await abrir({ 'GET /cacambas?subcontratadaId=3': [r020] });
    busca.valor = '';
    await tela.digitar('filtro-material', '4');
    expect(tela.porId('filtro-unidade').props.value).toBe('');
  });
});
