import { afterEach, describe, expect, it, vi } from 'vitest';
import { conteudoDe, montar, simularApi } from '@/test-utils/montar';
import CacambasPage from './page';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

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

afterEach(() => vi.unstubAllGlobals());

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
