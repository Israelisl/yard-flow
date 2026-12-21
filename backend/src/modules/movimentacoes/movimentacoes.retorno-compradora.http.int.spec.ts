import type { INestApplication } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, movimentacoes } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — retorno da compradora e troca de fixas (HTTP, banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let app: INestApplication;
  let base: string;
  let token: string;
  let c: Cenario;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await banco.limpar();
    c = await criarCenario(banco.db);
    ({ app, base } = await criarAppDeTeste(banco.url));

    // um único login para o arquivo todo (o login tem limite de tentativas por minuto)
    const resposta = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa: EMPRESA_DE_TESTE, email: EMAIL_DE_TESTE, senha: SENHA_DE_TESTE }),
    });
    expect(resposta.status).toBe(200);
    token = ((await resposta.json()) as { accessToken: string }).accessToken;
  });
  beforeEach(async () => {
    await banco.limpar();
    c = await criarCenario(banco.db, token);
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
  });

  const chamar = async (metodo: 'GET' | 'POST', caminho: string, corpo?: unknown, comToken = true) => {
    const resposta = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: {
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...(comToken ? { authorization: `Bearer ${token}` } : {}),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  };
  const ROTA = '/api/movimentacoes/retorno-compradora';
  const LISTA = '/api/movimentacoes/retorno-compradora/fixas-substituiveis';
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;
  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const novaFixa = async (mudancas: Partial<typeof cacambas.$inferInsert> = {}) => {
    const [nova] = await banco.db
      .insert(cacambas)
      .values({
        tenantId: c.empresa.id,
        numero: 'F001',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        proprietarioId: c.transportadoras.A.id,
        taraPadraoKg: '2370.00',
        statusCarga: 'EM_ENCHIMENTO',
        localId: c.locais.fixas.id,
        materialAtualId: c.materiais.material1.id,
        ...mudancas,
      })
      .returning();
    return nova;
  };
  const retorno = (): Record<string, unknown> => ({ cacambaId: c.cacambas.coletada.id });

  it('exige login', async () => {
    expect((await chamar('POST', ROTA, retorno(), false)).status).toBe(401);
    expect((await chamar('GET', `${LISTA}?cacambaId=${c.cacambas.coletada.id}`, undefined, false)).status).toBe(401);
    expect(await totalMovimentacoes()).toBe(0);
  });

  it('registra a volta para as vazias, sem material e sem pesagem (201)', async () => {
    const r = await chamar('POST', ROTA, { ...retorno(), motorista: '  José da Silva  ', observacao: '   ' });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'RETORNO_COMPRADORA',
      cacamba: { numero: 'R030' },
      localOrigem: { nome: 'Fora de Operação' },
      localDestino: { nome: 'Pátio Vazias' },
      material: null,
      usuario: { id: c.usuario.id, nome: 'Administrador de Teste' },
      motorista: 'José da Silva',
      observacao: null,
      taraKg: '2380.00',
      pesoBrutoKg: null,
      pesoLiquidoKg: null,
      numeroNf: null,
      grupoTrocaId: null,
    });
    expect(r.corpo.cacamba).toMatchObject({
      numero: 'R030',
      statusCarga: 'VAZIA',
      local: { nome: 'Pátio Vazias' },
      materialAtual: null,
    });
    expect(r.corpo.avisos).toEqual([]);
    expect(r.corpo.substituida).toBeNull();
    expect(await totalMovimentacoes()).toBe(1);
  });

  it('com local e data informados, vale o que veio no corpo', async () => {
    const r = await chamar('POST', ROTA, {
      ...retorno(),
      localDestinoId: c.locais.vazias.id,
      dataHora: '2026-11-05T08:30:00-03:00',
    });
    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao.dataHora).toBe('2026-11-05T11:30:00.000Z');
    expect(r.corpo.cacamba.local).toEqual({ id: c.locais.vazias.id, nome: 'Pátio Vazias' });
  });

  it('registra a troca de fixas: a que chega entra na baia e a fixa fica cheia para venda (201)', async () => {
    const f = await novaFixa();
    const r = await chamar('POST', ROTA, { ...retorno(), cacambaSubstituidaId: f.id });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'RETORNO_COMPRADORA',
      localDestino: { nome: 'Pátio Fixas' },
      material: { nome: 'Material 1' },
    });
    expect(r.corpo.cacamba).toMatchObject({
      statusCarga: 'EM_ENCHIMENTO',
      perfilUso: 'GIRO_SUBCONTRATADA',
      local: { nome: 'Pátio Fixas' },
      materialAtual: { nome: 'Material 1' },
    });
    expect(r.corpo.substituida.movimentacao).toMatchObject({
      tipoOperacao: 'TROCA_FIXA',
      cacamba: { numero: 'F001' },
      localOrigem: { nome: 'Pátio Fixas' },
      localDestino: { nome: 'Pátio Fixas' },
      material: { nome: 'Material 1' },
      taraKg: '2370.00',
      grupoTrocaId: r.corpo.movimentacao.grupoTrocaId,
    });
    expect(r.corpo.movimentacao.grupoTrocaId).toEqual(expect.any(String));
    expect(r.corpo.substituida.cacamba).toMatchObject({
      numero: 'F001',
      statusCarga: 'CHEIA_P_VENDA',
      local: { nome: 'Pátio Fixas' },
      materialAtual: { nome: 'Material 1' },
    });
    expect(r.corpo.avisos.map((a: { codigo: string }) => a.codigo)).toEqual(['FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA']);
    expect(await totalMovimentacoes()).toBe(2);
  });

  it('o resto do sistema enxerga a troca: a fixa substituída aparece nas cheias e é vendida normalmente', async () => {
    const f = await novaFixa();
    await chamar('POST', ROTA, { ...retorno(), cacambaSubstituidaId: f.id, dataHora: '2026-11-05T08:00:00-03:00' });

    const cheias = await chamar('GET', '/api/cacambas?statusCarga=CHEIA_P_VENDA&busca=F001');
    expect(cheias.corpo).toHaveLength(1);
    const historico = await chamar('GET', '/api/movimentacoes?tipoOperacao=TROCA_FIXA');
    expect(historico.status).toBe(200);
    expect(historico.corpo).toHaveLength(1);
    expect(historico.corpo[0]).toMatchObject({ cacamba: { numero: 'F001' } });

    const venda = await chamar('POST', '/api/movimentacoes/venda-coleta', {
      cacambaId: f.id,
      materialId: c.materiais.material1.id,
      pesoBrutoKg: 12370,
      dataHora: '2026-11-05T09:00:00-03:00',
    });
    expect(venda.status).toBe(201);
    expect(venda.corpo.cacamba).toMatchObject({ statusCarga: 'COLETADA' });
  });

  it('a somente-fixa volta pela troca, com a fixa escolhida pelo sistema quando só há uma', async () => {
    const [rf02] = await banco.db
      .insert(cacambas)
      .values({
        tenantId: c.empresa.id,
        numero: 'RF02',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'SOMENTE_FIXA',
        proprietarioId: c.transportadoras.A.id,
        taraPadraoKg: '2390.00',
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
      })
      .returning();
    const r = await chamar('POST', ROTA, { cacambaId: rf02.id });
    expect(r.status).toBe(201);
    expect(r.corpo.substituida.cacamba).toMatchObject({ numero: 'RF01', statusCarga: 'CHEIA_P_VENDA' });
    expect(r.corpo.avisos.map((a: { codigo: string }) => a.codigo)).toEqual([
      'SUBSTITUIDA_ESCOLHIDA_PELO_SISTEMA',
      'FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA',
    ]);
  });

  describe('corpo inválido → 400, sem gravar nada', () => {
    it.each([
      [
        'sem caçamba',
        (b: Record<string, unknown>) => {
          delete b.cacambaId;
        },
      ],
      [
        'corpo vazio',
        (b: Record<string, unknown>) => {
          for (const k of Object.keys(b)) delete b[k];
        },
      ],
      [
        'id da caçamba como texto',
        (b: Record<string, unknown>) => {
          b.cacambaId = '1';
        },
      ],
      [
        'id da substituída zero',
        (b: Record<string, unknown>) => {
          b.cacambaSubstituidaId = 0;
        },
      ],
      [
        'id do local como texto',
        (b: Record<string, unknown>) => {
          b.localDestinoId = '1';
        },
      ],
      [
        'substituída e local juntos',
        (b: Record<string, unknown>) => {
          b.cacambaSubstituidaId = 5;
          b.localDestinoId = 1;
        },
      ],
      [
        'motorista longo demais',
        (b: Record<string, unknown>) => {
          b.motorista = 'x'.repeat(101);
        },
      ],
      [
        'observação longa demais',
        (b: Record<string, unknown>) => {
          b.observacao = 'x'.repeat(1001);
        },
      ],
      [
        'data sem fuso',
        (b: Record<string, unknown>) => {
          b.dataHora = '2026-11-05T10:00:00';
        },
      ],
      [
        'material enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.materialId = 1;
        },
      ],
      [
        'tara enviada pelo cliente',
        (b: Record<string, unknown>) => {
          b.taraKg = 2380;
        },
      ],
      [
        'peso bruto enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = 2380;
        },
      ],
      [
        'NF enviada pelo cliente',
        (b: Record<string, unknown>) => {
          b.numeroNf = '123';
        },
      ],
      [
        'grupo de troca enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.grupoTrocaId = 'abc';
        },
      ],
      [
        'status enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.statusCarga = 'VAZIA';
        },
      ],
      [
        'usuário enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.usuarioId = 99;
        },
      ],
    ])('%s', async (_nome, alterar) => {
      const corpo = retorno();
      alterar(corpo);
      const r = await chamar('POST', ROTA, corpo);
      expect(r.status).toBe(400);
      expect(await totalMovimentacoes()).toBe(0);
      expect(await lerCacamba(c.cacambas.coletada.id)).toMatchObject({ statusCarga: 'COLETADA', versaoBackend: 1 });
    });

    it('a mensagem da substituída com o local explica a escolha', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), cacambaSubstituidaId: 5, localDestinoId: 1 });
      expect(r.corpo.message).toEqual([
        'informe cacambaSubstituidaId (troca de fixas) ou localDestinoId (volta para as vazias), não os dois',
      ]);
    });
  });

  describe('erros de regra trazem o código', () => {
    it('caçamba inexistente → 404', async () => {
      const r = await chamar('POST', ROTA, { cacambaId: 99999 });
      expect(r.status).toBe(404);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ENCONTRADA', statusCode: 404 });
    });

    it('caçamba que não está coletada → 409', async () => {
      const r = await chamar('POST', ROTA, { cacambaId: c.cacambas.cheia.id });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_COLETADA', statusCode: 409 });
      expect(r.corpo.message).toContain('cheia para venda');
    });

    it('o segundo retorno da mesma caçamba → 409, sem segunda movimentação', async () => {
      expect((await chamar('POST', ROTA, retorno())).status).toBe(201);
      const r = await chamar('POST', ROTA, retorno());
      expect(r.status).toBe(409);
      expect(await totalMovimentacoes()).toBe(1);
    });

    it.each([
      [
        'caçamba substituída inexistente',
        () => ({ cacambaSubstituidaId: 99999 }),
        'CACAMBA_SUBSTITUIDA_NAO_ENCONTRADA',
      ],
      ['local inexistente', () => ({ localDestinoId: 99999 }), 'LOCAL_NAO_ENCONTRADO'],
      ['local que não é de vazias', () => ({ localDestinoId: c.locais.cheias.id }), 'LOCAL_NAO_RECEBE_VAZIA'],
      [
        'de giro no lugar da somente-fixa',
        () => ({ cacambaSubstituidaId: c.cacambas.fixa.id }),
        'PERFIL_DIFERENTE_DA_SUBSTITUIDA',
      ],
      ['data no futuro', () => ({ dataHora: new Date(Date.now() + 60 * 60 * 1000).toISOString() }), 'DATA_NO_FUTURO'],
    ])('%s → 422', async (_nome, extra, codigo) => {
      const r = await chamar('POST', ROTA, { ...retorno(), ...extra() });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo, statusCode: 422 });
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('substituída que não está na baia → 409', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), cacambaSubstituidaId: c.cacambas.cheia.id });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA', statusCode: 409 });
    });

    it('tipo diferente da substituída → 422', async () => {
      const f = await novaFixa({ tipoRecipiente: 'POLI_ECOLOGICA' });
      const r = await chamar('POST', ROTA, { ...retorno(), cacambaSubstituidaId: f.id });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'TIPO_DIFERENTE_DA_SUBSTITUIDA' });
      expect(await lerCacamba(f.id)).toMatchObject({ statusCarga: 'EM_ENCHIMENTO', versaoBackend: 1 });
    });
  });

  describe('lista de fixas substituíveis', () => {
    it('lista as compatíveis, no formato da listagem de caçambas', async () => {
      await novaFixa();
      await novaFixa({ numero: 'F002', tipoRecipiente: 'POLI_ECOLOGICA' });
      const r = await chamar('GET', `${LISTA}?cacambaId=${c.cacambas.coletada.id}`);
      expect(r.status).toBe(200);
      expect(r.corpo).toHaveLength(1);
      expect(r.corpo[0]).toMatchObject({
        numero: 'F001',
        statusCarga: 'EM_ENCHIMENTO',
        local: { nome: 'Pátio Fixas' },
        materialAtual: { nome: 'Material 1' },
      });
    });

    it.each([
      ['sem cacambaId', ''],
      ['cacambaId zero', '?cacambaId=0'],
      ['cacambaId texto', '?cacambaId=abc'],
      ['campo desconhecido', '?cacambaId=1&outro=2'],
    ])('%s → 400', async (_nome, consulta) => {
      expect((await chamar('GET', `${LISTA}${consulta}`)).status).toBe(400);
    });

    it('caçamba inexistente → 404; não coletada → 409', async () => {
      const inexistente = await chamar('GET', `${LISTA}?cacambaId=99999`);
      expect(inexistente.status).toBe(404);
      expect(inexistente.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ENCONTRADA' });
      const naoColetada = await chamar('GET', `${LISTA}?cacambaId=${c.cacambas.r1.id}`);
      expect(naoColetada.status).toBe(409);
      expect(naoColetada.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_COLETADA' });
    });
  });
});
