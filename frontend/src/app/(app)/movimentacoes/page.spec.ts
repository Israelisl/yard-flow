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

describe('corrigir lançamento', () => {
  const lancamento = {
    id: 'mov-1',
    tipoOperacao: 'RETORNO_CHEIA',
    dataHora: '2026-12-21T12:00:00.750Z',
    cacamba: { id: 10, numero: 'R010' },
    localOrigem: null,
    localDestino: { id: 2, nome: 'Pátio Cheias' },
    subcontratada: null,
    material: null,
    motorista: null,
    taraKg: '2450.00',
    pesoBrutoKg: '5400.00',
    pesoLiquidoKg: '2950.00',
    numeroNf: '123',
    justificativa: null,
    estornada: false,
    observacao: null,
  };

  async function corrigir() {
    const { tela, envios } = await abrir({
      'GET /movimentacoes': [lancamento],
      'POST /movimentacoes/mov-1/estorno': registrada,
    });
    const menu = tela.achar((el) => el.props.ariaLabel === 'Ações da movimentação R010');
    (menu.props.itens as { label: string; onClick: () => void }[])
      .find((i) => i.label === 'Corrigir lançamento')
      ?.onClick();
    await tela.assentar();
    const justificativa = tela.achar((el) => el.props['aria-label'] === 'Justificativa para corrigir lançamento');
    (justificativa.props.onChange as (e: unknown) => void)({ target: { value: 'Peso errado' } });
    await tela.assentar();
    await tela.clicar('Estornar e editar');
    await tela.digitar('mov-peso-nf', '3.000');
    return { tela, relancar: async () => (await tela.enviar('mov-bruto'), envios.at(-1)?.corpo) };
  }

  it('relança com o horário e a tara da pesagem original', async () => {
    const { relancar } = await corrigir();
    expect(await relancar()).toMatchObject({ dataHora: '2026-12-21T12:00:00.750Z', taraKg: 2450, pesoNfKg: 3000 });
  });

  it('aceita horário novo e larga a tara ao trocar de caçamba', async () => {
    const { tela, relancar } = await corrigir();
    await tela.digitar('mov-data', '2026-12-21T08:15');
    await tela.digitar('mov-cacamba', '11');
    const corpo = await relancar();
    expect(corpo).toMatchObject({ cacambaId: 11, dataHora: '2026-12-21T08:15:00-03:00' });
    expect(corpo).not.toHaveProperty('taraKg');
  });

  it('não leva horário nem tara para o lançamento seguinte', async () => {
    const { tela, relancar } = await corrigir();
    await relancar();
    expect(tela.porId('mov-data').props.value).toBe('');
    expect(tela.elementos().some((el) => el.props.id === 'mov-tara')).toBe(false);
  });
});

describe('fixa substituída no retorno da compradora', () => {
  async function comFixaEscolhida() {
    const { tela, envios } = await abrir({
      'GET /movimentacoes/retorno-compradora/fixas-substituiveis': [cacamba(20, 'F020', 'EM_ENCHIMENTO')],
      'POST /movimentacoes/retorno-compradora': registrada,
    });
    await tela.clicar('Retorno compradora');
    await tela.digitar('mov-cacamba', '10');
    await tela.digitar('mov-fixa', '20');
    expect(tela.porId('mov-fixa').props.value).toBe('20');
    return { tela, envios };
  }

  it('é esquecida ao trocar de caçamba', async () => {
    const { tela, envios } = await comFixaEscolhida();
    await tela.digitar('mov-cacamba', '11');
    await tela.enviar('mov-fixa');
    expect(envios[0].corpo).not.toHaveProperty('cacambaSubstituidaId');
  });

  it('é esquecida ao trocar de aba', async () => {
    const { tela } = await comFixaEscolhida();
    await tela.clicar('Saída vazia');
    await tela.clicar('Retorno compradora');
    expect(tela.porId('mov-fixa').props.value).toBe('');
  });
});

it('separa as caçambas que servem para a aba das outras, sem esconder nenhuma', async () => {
  const { tela } = await abrir();
  const grupos = () =>
    tela
      .elementos()
      .filter((el) => el.type === 'optgroup')
      .map((el) => [el.props.label, (el.props.children as { key: string }[]).map((o) => o.key)]);
  expect(grupos()).toEqual([
    ['Servem para esta operação', ['11']],
    ['Outras', ['10']],
  ]);
});
