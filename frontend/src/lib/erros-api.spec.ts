import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chamarProxyCliente,
  encerrarSessao,
  formatarDataPtBr,
  formatarDataSomentePtBr,
  formatarKgPtBr,
  hojeEmSaoPaulo,
  lerNumeroPtBr,
  rotuloFuncaoLocal,
  rotuloPerfilUso,
  rotuloStatusCarga,
  rotuloTipoOperacao,
  rotuloTipoParceiro,
  rotuloTipoRecipiente,
} from './erros-api';

describe('envio de lançamentos', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('repete a mesma chave enquanto não há resposta e troca depois de confirmado', async () => {
    const chaves: (string | undefined)[] = [];
    const respostas = [new TypeError('sem rede'), 503, 201, 201];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init: { headers: Record<string, string> }) => {
        chaves.push(init.headers['idempotency-key']);
        const r = respostas.shift();
        if (r instanceof Error) throw r;
        return Response.json({}, { status: r as number });
      }),
    );
    const enviar = () => chamarProxyCliente('/movimentacoes/saida-vazia', { metodo: 'POST', corpo: { cacambaId: 1 } });
    for (let i = 0; i < 4; i++) await enviar();
    expect(chaves[0]).toMatch(/^[\w-]{8,64}$/);
    expect(chaves.slice(1, 3)).toEqual([chaves[0], chaves[0]]);
    expect(chaves[3]).not.toBe(chaves[0]);

    respostas.push(200);
    await chamarProxyCliente('/auth/reautenticar', { metodo: 'POST', corpo: { senha: 'x' } });
    expect(chaves[4]).toBeUndefined();
  });
});

describe('erros-api helpers de formatação', () => {
  it('usa o dia de São Paulo, não o de UTC', () => {
    expect(hojeEmSaoPaulo(new Date('2026-12-22T01:30:00Z'))).toBe('2026-12-21');
    expect(hojeEmSaoPaulo(new Date('2026-12-22T12:00:00Z'))).toBe('2026-12-22');
  });

  it('formata datas ISO YYYY-MM-DD para pt-BR sem deslocamento de fuso', () => {
    expect(formatarDataSomentePtBr('2026-12-21')).toBe('21/12/2026');
    expect(formatarDataSomentePtBr('2026-01-05T00:00:00Z')).toBe('05/01/2026');
  });

  it('mostra data e hora de São Paulo mesmo com o aparelho em outro fuso', () => {
    vi.stubEnv('TZ', 'America/Manaus');
    try {
      expect(new Date('2026-12-26T12:00:00Z').getHours()).toBe(8);
      expect(formatarDataPtBr('2026-12-26T12:00:00Z')).toBe('26/12/2026, 09:00');
      expect(formatarDataSomentePtBr('Sat, 26 Dec 2026 03:30:00 GMT')).toBe('26/12/2026');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('traduz enums de situação de carga e tipo de operação para rótulos legíveis', () => {
    expect(rotuloStatusCarga('VAZIA')).toBe('Vazia');
    expect(rotuloStatusCarga('EM_ENCHIMENTO')).toBe('Em enchimento');
    expect(rotuloStatusCarga('CHEIA_P_VENDA')).toBe('Cheia p/ venda');
    expect(rotuloTipoOperacao('SAIDA_VAZIA')).toBe('Saída vazia');
    expect(rotuloTipoOperacao('RETORNO_CHEIA')).toBe('Retorno cheia');
    expect(rotuloTipoOperacao('CORRECAO_NF')).toBe('Correção de NF');
  });

  it('traduz classificação de parceiro, função de local, tipo e perfil de caçamba', () => {
    expect(rotuloTipoParceiro()).toBe('Unidade externa');
    expect(rotuloTipoParceiro('UNIDADE_EXTERNA')).toBe('Unidade externa');
    expect(rotuloTipoParceiro('SUBCONTRATADA')).toBe('Subcontratada');
    expect(rotuloTipoParceiro('CLIENTE')).toBe('Cliente');
    expect(rotuloTipoParceiro('OPERACAO_EXTERNA')).toBe('Operação externa');
    expect(rotuloFuncaoLocal('VAZIAS_GIRO')).toBe('Vazias (giro)');
    expect(rotuloTipoRecipiente('ROLL_ON_RETA')).toBe('Roll-on reta');
    expect(rotuloPerfilUso('GIRO_SUBCONTRATADA')).toBe('Giro (unidade externa)');
    expect(rotuloPerfilUso('SOMENTE_FIXA')).toBe('Somente fixa');
  });

  it('usa hífen simples quando peso está ausente', () => {
    expect(formatarKgPtBr(null)).toBe('-');
    expect(formatarKgPtBr(2450)).toBe('2.450,00 kg');
  });
});

describe('lerNumeroPtBr', () => {
  it.each([
    ['2.400', 2400],
    ['12.430,5', 12430.5],
    ['1.234.567,89', 1234567.89],
    ['2400', 2400],
    ['4,25', 4.25],
    ['5400.00', 5400],
    [' 10 ', 10],
  ])('lê %s', (texto, valor) => expect(lerNumeroPtBr(texto)).toBe(valor));

  it.each(['', 'abc', '2.40.0', '1,234.5', '10,123', '-5', '1e3'])('recusa %j', (texto) =>
    expect(lerNumeroPtBr(texto)).toBeNull(),
  );
});

describe('encerrarSessao', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['confirmado', async () => Response.json({ ok: true, revogada: true }), '/login'],
    [
      'sem confirmação da API',
      async () => Response.json({ ok: true, revogada: false }),
      '/login?motivo=saida-incompleta',
    ],
    ['recusado', async () => Response.json({}, { status: 403 }), '/login?motivo=saida-incompleta'],
    ['sem rede', async () => Promise.reject(new TypeError('sem rede')), '/login?motivo=saida-incompleta'],
  ])('%s leva ao login com o aviso certo', async (_nome, api, destino) => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(api));
    await encerrarSessao();
    expect(assign).toHaveBeenCalledExactlyOnceWith(destino);
  });
});

it('sessão expirada no meio do uso leva ao login com o motivo e o retorno', async () => {
  const replace = vi.fn();
  vi.stubGlobal('window', { location: { pathname: '/cacambas', search: '?onde=PATIO', replace } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 401 })));
  await chamarProxyCliente('/cacambas');
  vi.unstubAllGlobals();
  expect(replace).toHaveBeenCalledExactlyOnceWith('/login?retorno=%2Fcacambas%3Fonde%3DPATIO&motivo=expirada');
});

it('troca de fixa tem rótulo, em vez do código', () => {
  expect(rotuloTipoOperacao('TROCA_FIXA')).toBe('Troca de fixa');
});
