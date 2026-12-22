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

it('vinda de uma unidade externa, a lista mostra só as caçambas dela e diz isso', async () => {
  busca.valor = 'subcontratadaId=3';
  const r020 = { id: 1, numero: 'R020', statusCarga: 'EM_ENCHIMENTO', subcontratada: { id: 3, nome: 'Unidade A' } };
  vi.stubGlobal('fetch', simularApi({ 'GET /cacambas?subcontratadaId=3': [r020] }).fetchFalso);
  const tela = montar(conteudoDe(CacambasPage));
  await tela.assentar();
  expect(tela.html()).toContain('R020');
  expect(tela.html()).toMatch(/Mostrando só.*Unidade A.*href="\/cacambas"[^>]*>Ver todas/);
});
