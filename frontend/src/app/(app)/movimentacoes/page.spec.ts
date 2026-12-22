import { afterEach, describe, expect, it, vi } from 'vitest';
import { conteudoDe, montar, simularApi } from '@/test-utils/montar';
import MovimentacoesPage from './page';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

const cacamba = (id: number, numero: string, statusCarga: string) => ({ id, numero, statusCarga, bloqueada: false });

const registrada = { movimentacao: { tipoOperacao: 'RETORNO_CHEIA', cacamba: { id: 10, numero: 'R010' } } };

async function abrir(rotas: Record<string, unknown> = {}) {
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 1, nome: 'Admin Demo', perfil: 'ADMIN' } },
    'GET /cacambas': [cacamba(10, 'R010', 'EM_ENCHIMENTO'), cacamba(11, 'R011', 'VAZIA')],
    'POST /movimentacoes/retorno-cheia': registrada,
    ...rotas,
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(conteudoDe(MovimentacoesPage));
  await tela.assentar();
  return { tela, envios: api.envios };
}

afterEach(() => vi.unstubAllGlobals());

describe('peso digitado no retorno cheia', () => {
  async function lancar(bruto: string, nf: string) {
    const { tela, envios } = await abrir();
    await tela.clicar('Retorno cheia');
    await tela.digitar('mov-cacamba', '10');
    await tela.digitar('mov-bruto', bruto);
    await tela.digitar('mov-peso-nf', nf);
    await tela.enviar('mov-bruto');
    return { tela, envios };
  }

  it('lê ponto como separador de milhar', async () => {
    const { envios } = await lancar('12.430', '10.000,5');
    expect(envios[0].corpo).toMatchObject({ pesoBrutoKg: 12430, pesoNfKg: 10000.5 });
  });

  it('não envia peso que não dá para ler e aponta o campo', async () => {
    const { tela, envios } = await lancar('12430', '10.00.0');
    expect(envios).toEqual([]);
    expect(tela.html()).toContain('Peso líquido da NF inválido');
  });
});
