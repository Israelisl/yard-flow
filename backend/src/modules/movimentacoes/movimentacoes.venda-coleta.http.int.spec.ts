import type { INestApplication } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacambas, movimentacoes } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { CacambasService } from '../cacambas/cacambas.service';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — venda/coleta (HTTP, banco de testes)', () => {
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
    expect(resposta.status).toBe(200); // o login responde 200, não 201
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
  const ROTA = '/api/movimentacoes/venda-coleta';
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;
  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];

  const venda = (): Record<string, unknown> => ({
    cacambaId: c.cacambas.cheia.id,
    materialId: c.materiais.material1.id,
    pesoBrutoKg: 12410,
    numeroNf: 'NF-9001',
  });
  const bloquear = async () => {
    const r = await chamar('POST', '/api/movimentacoes/retorno-cheia', {
      cacambaId: c.cacambas.naSub.id,
      pesoBrutoKg: 13430,
      numeroNf: 'NF-1001',
      pesoNfKg: 10000,
      justificativa: 'NF da subcontratada com peso errado',
    });
    expect(r.status).toBe(201);
    expect(r.corpo.cacamba.bloqueada).toBe(true);
  };

  it('exige login', async () => {
    const r = await chamar('POST', ROTA, venda(), false);
    expect(r.status).toBe(401);
    expect(await totalMovimentacoes()).toBe(0);
  });

  it('registra a venda, coleta a caçamba e avisa do nome de venda (201)', async () => {
    const r = await chamar('POST', ROTA, {
      ...venda(),
      numeroNf: '  NF-9001  ',
      motorista: '  José da Silva  ',
      observacao: '   ',
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'VENDA_COLETA',
      cacamba: { numero: 'R020' },
      localOrigem: { nome: 'Pátio Cheias' },
      localDestino: { nome: 'Fora de Operação' },
      subcontratada: null,
      material: { nome: 'Material 1 Contaminado' }, // o nome de venda
      usuario: { id: c.usuario.id, nome: 'Administrador de Teste' }, // quem lança vem do login, não do corpo
      motorista: 'José da Silva', // espaços das pontas saem
      observacao: null, // texto só com espaços vale como não informado
      justificativa: null,
      taraKg: '2410.00', // a tara cadastrada
      pesoBrutoKg: '12410.00',
      pesoLiquidoKg: '10000.00', // calculado pelo sistema
      numeroNf: 'NF-9001',
      pesoNfKg: null, // a venda não tem peso de NF nem divergência
      divergenciaPercentual: null,
    });
    expect(r.corpo.cacamba).toMatchObject({
      numero: 'R020',
      statusCarga: 'COLETADA',
      bloqueada: false,
      local: { nome: 'Fora de Operação' },
      subcontratada: null,
      materialAtual: null,
    });
    expect(r.corpo.avisos).toEqual([
      {
        codigo: 'MATERIAL_COM_NOME_DE_VENDA',
        mensagem:
          'O material Material 1 é vendido como Material 1 Contaminado: a venda ficou registrada com esse nome.',
      },
    ]);
    expect(await totalMovimentacoes()).toBe(1);
  });

  it('com tara, data e local informados, vale o que veio no corpo', async () => {
    const r = await chamar('POST', ROTA, {
      ...venda(),
      pesoBrutoKg: 12430.5,
      taraKg: 2430.5,
      dataHora: '2026-01-15T08:30:00-03:00',
      localDestinoId: c.locais.fora.id,
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      taraKg: '2430.50',
      pesoBrutoKg: '12430.50',
      pesoLiquidoKg: '10000.00',
      dataHora: '2026-01-15T11:30:00.000Z',
    });
  });

  it('sem número de NF (ou só com espaços), registra e avisa que a NF está pendente', async () => {
    for (const numeroNf of [undefined, null, '   ']) {
      await banco.limpar();
      c = await criarCenario(banco.db, token);
      const r = await chamar('POST', ROTA, { ...venda(), numeroNf });

      expect(r.status).toBe(201);
      expect(r.corpo.movimentacao.numeroNf).toBeNull();
      expect(r.corpo.avisos.map((a: { codigo: string }) => a.codigo)).toEqual([
        'MATERIAL_COM_NOME_DE_VENDA',
        'NF_PENDENTE',
      ]);
    }
  });

  it('vende a caçamba de giro vazia que encheu no pátio, com a carga confirmada pela pesagem', async () => {
    const r = await chamar('POST', ROTA, { ...venda(), cacambaId: c.cacambas.r1.id, pesoBrutoKg: 12400 });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      localOrigem: { nome: 'Pátio Vazias' },
      taraKg: '2400.00',
      pesoLiquidoKg: '10000.00',
    });
    expect(r.corpo.cacamba).toMatchObject({ statusCarga: 'COLETADA', materialAtual: null });
  });

  it('vende a caçamba fixa em enchimento na baia, como na troca de fixas', async () => {
    const r = await chamar('POST', ROTA, { ...venda(), cacambaId: c.cacambas.fixa.id, pesoBrutoKg: 12390 });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      cacamba: { numero: 'RF01' },
      localOrigem: { nome: 'Pátio Fixas' },
      localDestino: { nome: 'Fora de Operação' },
      taraKg: '2390.00',
      pesoLiquidoKg: '10000.00',
    });
    expect(r.corpo.cacamba).toMatchObject({ statusCarga: 'COLETADA', materialAtual: null });
  });

  it('material diferente do da caçamba é aceito, com aviso', async () => {
    const r = await chamar('POST', ROTA, { ...venda(), materialId: c.materiais.materialRollOn.id });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao.material).toMatchObject({ nome: 'Material Só Roll-on' });
    expect(r.corpo.avisos).toEqual([
      {
        codigo: 'MATERIAL_DIFERENTE_DO_DA_CACAMBA',
        mensagem: 'A caçamba R020 estava com Material 1 e a venda informa Material Só Roll-on.',
      },
    ]);
  });

  it('a caçamba bloqueada só é vendida depois que a correção da NF a libera', async () => {
    await bloquear();
    const corpo = { ...venda(), cacambaId: c.cacambas.naSub.id, pesoBrutoKg: 13430 };

    const recusada = await chamar('POST', ROTA, corpo);
    expect(recusada.status).toBe(409);
    expect(recusada.corpo).toMatchObject({ codigo: 'CACAMBA_BLOQUEADA_PARA_VENDA' });

    const correcao = await chamar('POST', '/api/movimentacoes/correcao-nf', {
      cacambaId: c.cacambas.naSub.id,
      pesoNfKg: 10800,
    });
    expect(correcao.status).toBe(201);

    const r = await chamar('POST', ROTA, corpo);
    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({ localOrigem: { nome: 'Pátio Misto' }, pesoLiquidoKg: '11000.00' });
    expect(r.corpo.cacamba).toMatchObject({ statusCarga: 'COLETADA', bloqueada: false });
  });

  it('filtra as caçambas bloqueadas e recusa valor que não é booleano', async () => {
    await bloquear();

    const bloqueadas = await chamar('GET', '/api/cacambas?bloqueada=true');
    expect(bloqueadas.corpo.map((x: { id: number }) => x.id)).toEqual([c.cacambas.naSub.id]);

    const liberadas = await chamar('GET', '/api/cacambas?statusCarga=CHEIA_P_VENDA&bloqueada=false');
    const idsLiberadas = liberadas.corpo.map((x: { id: number }) => x.id);
    expect(idsLiberadas).toContain(c.cacambas.cheia.id);
    expect(idsLiberadas).not.toContain(c.cacambas.naSub.id);

    expect((await chamar('GET', '/api/cacambas?bloqueada=talvez')).status).toBe(400);
  });

  describe('NF da venda pendente', () => {
    const idCheia = () => c.cacambas.cheia.id;
    const vender = async (extra: Record<string, unknown> = {}) => {
      const { numeroNf: _semNf, ...semNf } = venda();
      const r = await chamar('POST', ROTA, { ...semNf, ...extra });
      expect(r.status).toBe(201);
      return r.corpo;
    };
    const pendentes = async () =>
      (await chamar('GET', '/api/cacambas?nfPendente=true')).corpo.map((x: { id: number }) => x.id);

    it('marca a coletada sem NF e desmarca quando a NF é preenchida', async () => {
      const { movimentacao, cacamba } = await vender();
      expect(cacamba.nfPendente).toBe(true);
      expect(await pendentes()).toEqual([idCheia()]);

      const demais = (await chamar('GET', '/api/cacambas?nfPendente=false')).corpo;
      expect(demais.length).toBeGreaterThan(0);
      expect(demais.map((x: { id: number }) => x.id)).not.toContain(idCheia());

      await banco.db.update(movimentacoes).set({ numeroNf: 'NF-9001' }).where(eq(movimentacoes.id, movimentacao.id));
      expect(await pendentes()).toEqual([]);
    });

    it('venda estornada deixa de contar e aparece como estornada no histórico', async () => {
      const { movimentacao } = await vender();
      const estorno = await chamar('POST', `/api/movimentacoes/${movimentacao.id}/estorno`, {
        justificativa: 'Lançamento feito por engano',
      });
      expect(estorno.status).toBe(201);

      expect(await pendentes()).toEqual([]);
      const historico = (await chamar('GET', '/api/movimentacoes')).corpo as { id: string; estornada: boolean }[];
      expect(historico).toHaveLength(2);
      expect(historico.filter((m) => m.estornada).map((m) => m.id)).toEqual([movimentacao.id]);
    });

    it('NF que faltou numa venda antiga não marca a caçamba vendida de novo com NF', async () => {
      await vender({ dataHora: '2026-01-15T08:30:00-03:00' });
      await banco.db
        .update(cacambas)
        .set({ statusCarga: 'CHEIA_P_VENDA', localId: c.locais.cheias.id, materialAtualId: c.materiais.material1.id })
        .where(eq(cacambas.id, idCheia()));
      expect(await pendentes()).toEqual([]);

      await vender({ numeroNf: 'NF-9002' });
      expect(await pendentes()).toEqual([]);
    });

    it('recusa valor que não é booleano', async () => {
      expect((await chamar('GET', '/api/cacambas?nfPendente=talvez')).status).toBe(400);
    });
  });

  it('o resto do sistema enxerga a caçamba coletada e a venda no histórico', async () => {
    await chamar('POST', ROTA, venda());

    const coletadas = await chamar('GET', '/api/cacambas?statusCarga=COLETADA&busca=R020');
    expect(coletadas.corpo).toHaveLength(1);
    expect(coletadas.corpo[0]).toMatchObject({
      numero: 'R020',
      statusCarga: 'COLETADA',
      local: { nome: 'Fora de Operação' },
      materialAtual: null,
    });

    const cheias = await chamar('GET', '/api/cacambas?statusCarga=CHEIA_P_VENDA&busca=R020');
    expect(cheias.corpo).toHaveLength(0);

    const historico = await chamar('GET', '/api/movimentacoes?tipoOperacao=VENDA_COLETA');
    expect(historico.corpo).toHaveLength(1);
    expect(historico.corpo[0]).toMatchObject({
      cacamba: { numero: 'R020' },
      pesoLiquidoKg: '10000.00',
      numeroNf: 'NF-9001',
    });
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
        'sem material',
        (b: Record<string, unknown>) => {
          delete b.materialId;
        },
      ],
      [
        'sem peso bruto',
        (b: Record<string, unknown>) => {
          delete b.pesoBrutoKg;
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
        'id do material zero',
        (b: Record<string, unknown>) => {
          b.materialId = 0;
        },
      ],
      [
        'id do local como texto',
        (b: Record<string, unknown>) => {
          b.localDestinoId = '5';
        },
      ],
      [
        'peso bruto como texto',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = '12410';
        },
      ],
      [
        'peso bruto zero',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = 0;
        },
      ],
      [
        'peso bruto negativo',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = -1;
        },
      ],
      [
        'peso bruto com 3 casas decimais',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = 12410.123;
        },
      ],
      [
        'peso bruto acima do limite',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = 100000.01;
        },
      ],
      [
        'tara negativa',
        (b: Record<string, unknown>) => {
          b.taraKg = -1;
        },
      ],
      [
        'NF longa demais',
        (b: Record<string, unknown>) => {
          b.numeroNf = 'x'.repeat(51);
        },
      ],
      [
        'NF como número',
        (b: Record<string, unknown>) => {
          b.numeroNf = 9001;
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
          b.dataHora = '2026-10-30T10:00:00';
        },
      ],
      [
        'peso líquido enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.pesoLiquidoKg = 10000;
        },
      ],
      [
        'peso da NF enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.pesoNfKg = 10000;
        },
      ],
      [
        'justificativa enviada pelo cliente',
        (b: Record<string, unknown>) => {
          b.justificativa = 'qualquer';
        },
      ],
      [
        'status enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.statusCarga = 'COLETADA';
        },
      ],
      [
        'bloqueio enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.bloqueada = false;
        },
      ],
      [
        'usuário enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.usuarioId = 99;
        },
      ],
    ])('%s', async (_nome, alterar) => {
      const corpo = venda();
      alterar(corpo);
      const r = await chamar('POST', ROTA, corpo);
      expect(r.status).toBe(400);
      expect(await totalMovimentacoes()).toBe(0);
      expect(await lerCacamba(c.cacambas.cheia.id)).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', versaoBackend: 1 });
    });
  });

  describe('erros de regra trazem o código', () => {
    it('caçamba inexistente → 404', async () => {
      const r = await chamar('POST', ROTA, { ...venda(), cacambaId: 99999 });
      expect(r.status).toBe(404);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ENCONTRADA', statusCode: 404 });
    });

    it.each([
      ['ainda na subcontratada', () => c.cacambas.naSub.id, 'CACAMBA_AINDA_NA_SUBCONTRATADA', 'subcontratada'],
      ['já coletada', () => c.cacambas.coletada.id, 'CACAMBA_JA_COLETADA', 'já foi coletada'],
    ])('caçamba %s → 409', async (_nome, cacambaId, codigo, trecho) => {
      const r = await chamar('POST', ROTA, { ...venda(), cacambaId: cacambaId() });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo, statusCode: 409 });
      expect(r.corpo.message).toContain(trecho);
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('a segunda venda da mesma caçamba → 409, sem segunda movimentação', async () => {
      expect((await chamar('POST', ROTA, venda())).status).toBe(201);
      const r = await chamar('POST', ROTA, venda());
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_JA_COLETADA' });
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('caçamba somente-fixa vazia → 422', async () => {
      await banco.db
        .update(cacambas)
        .set({ perfilUso: 'SOMENTE_FIXA', statusCarga: 'VAZIA', localId: c.locais.vazias.id, materialAtualId: null })
        .where(eq(cacambas.id, c.cacambas.cheia.id));
      const r = await chamar('POST', ROTA, venda());
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_SOMENTE_FIXA', statusCode: 422 });
    });

    it('peso bruto que não passa da tara → 422, citando os pesos', async () => {
      const r = await chamar('POST', ROTA, { ...venda(), pesoBrutoKg: 2410 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'PESO_LIQUIDO_INVALIDO', statusCode: 422 });
      expect(r.corpo.message).toContain('2.410,00');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('material inexistente → 422', async () => {
      const r = await chamar('POST', ROTA, { ...venda(), materialId: 99999 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'MATERIAL_NAO_ENCONTRADO' });
    });

    it.each([
      ['inativo', () => c.materiais.materialInativo.id, 'MATERIAL_INATIVO'],
      ['de compradora inativa', () => c.materiais.materialDeCompradoraInativa.id, 'COMPRADORA_INATIVA'],
      ['de outro proprietário', () => c.materiais.material3.id, 'MATERIAL_DE_OUTRO_PROPRIETARIO'],
    ])('material %s → 422', async (_nome, materialId, codigo) => {
      const r = await chamar('POST', ROTA, { ...venda(), materialId: materialId() });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo, statusCode: 422 });
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('local inexistente → 422', async () => {
      const r = await chamar('POST', ROTA, { ...venda(), localDestinoId: 99999 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'LOCAL_NAO_ENCONTRADO' });
    });

    it('local que não é fora de operação → 422', async () => {
      const r = await chamar('POST', ROTA, { ...venda(), localDestinoId: c.locais.vazias.id });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'LOCAL_NAO_RECEBE_COLETADA', statusCode: 422 });
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('data no futuro → 422', async () => {
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const r = await chamar('POST', ROTA, { ...venda(), dataHora: amanha });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    });

    it('data anterior ao retorno → 422', async () => {
      await bloquear();
      await chamar('POST', '/api/movimentacoes/correcao-nf', { cacambaId: c.cacambas.naSub.id, pesoNfKg: 10800 });
      const r = await chamar('POST', ROTA, {
        ...venda(),
        cacambaId: c.cacambas.naSub.id,
        pesoBrutoKg: 13430,
        dataHora: '2020-01-01T10:00:00Z',
      });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO' });
    });
  });

  it('o ciclo completo pela API: saída, retorno e venda, e a caçamba termina coletada', async () => {
    const saida = await chamar('POST', '/api/movimentacoes/saida-vazia', {
      cacambaId: c.cacambas.r1.id,
      subcontratadaId: c.subcontratadas.sub1.id,
      materialId: c.materiais.material1.id,
    });
    expect(saida.status).toBe(201);

    const retorno = await chamar('POST', '/api/movimentacoes/retorno-cheia', {
      cacambaId: c.cacambas.r1.id,
      pesoBrutoKg: 12400,
      numeroNf: 'NF-2001',
      pesoNfKg: 10000,
      localDestinoId: c.locais.cheias.id, // há mais de um pátio que recebe cheias, então o destino é informado
    });
    expect(retorno.status).toBe(201);
    expect(retorno.corpo.cacamba.bloqueada).toBe(false);

    const r = await chamar('POST', ROTA, {
      cacambaId: c.cacambas.r1.id,
      materialId: c.materiais.material1.id,
      pesoBrutoKg: 12400,
    });
    expect(r.status).toBe(201);
    expect(r.corpo.cacamba).toMatchObject({ statusCarga: 'COLETADA', materialAtual: null });

    const historico = await chamar('GET', `/api/movimentacoes?cacambaId=${c.cacambas.r1.id}`);
    expect(historico.status).toBe(200);
    expect(historico.corpo.map((m: { tipoOperacao: string }) => m.tipoOperacao).sort()).toEqual([
      'RETORNO_CHEIA',
      'SAIDA_VAZIA',
      'VENDA_COLETA',
    ]);
  });

  describe('Idempotency-Key', () => {
    const enviar = async (rota: string, corpo: unknown, chave?: string) => {
      const r = await fetch(`${base}${rota}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          ...(chave === undefined ? {} : { 'idempotency-key': chave }),
        },
        body: JSON.stringify(corpo),
      });
      return { status: r.status, corpo: await r.json() };
    };
    const CHAVE = 'envio-0001';

    it('envios repetidos ou simultâneos gravam uma vez e devolvem a mesma resposta', async () => {
      const simultaneos = await Promise.all(Array.from({ length: 5 }, () => enviar(ROTA, venda(), CHAVE)));
      const depois = await enviar(ROTA, venda(), CHAVE);
      expect([...simultaneos, depois].map((r) => r.status)).toEqual(Array(6).fill(201));
      for (const r of simultaneos) expect(r.corpo).toEqual(depois.corpo);
      expect(depois.corpo.avisos).toHaveLength(1);
      expect(await totalMovimentacoes()).toBe(1);

      // o estorno também: repetir não vira "já estornada"
      const estorno = `/api/movimentacoes/${depois.corpo.movimentacao.id}/estorno`;
      const justificativa = { justificativa: 'Lançado por engano' };
      const [e1, e2] = [
        await enviar(estorno, justificativa, 'estorno-01'),
        await enviar(estorno, justificativa, 'estorno-01'),
      ];
      expect(e1.status).toBe(201);
      expect(e2).toEqual(e1);
      expect(await totalMovimentacoes()).toBe(2);
    });

    it('a repetição da troca de fixas traz também a substituída', async () => {
      await banco.db.update(cacambas).set({ perfilUso: 'SOMENTE_FIXA' }).where(eq(cacambas.id, c.cacambas.coletada.id));
      const corpo = { cacambaId: c.cacambas.coletada.id, cacambaSubstituidaId: c.cacambas.fixa.id };
      const primeiro = await enviar('/api/movimentacoes/retorno-compradora', corpo, CHAVE);
      expect(primeiro.status).toBe(201);
      expect(primeiro.corpo.substituida.cacamba.numero).toBe('RF01');
      expect(await enviar('/api/movimentacoes/retorno-compradora', corpo, CHAVE)).toEqual(primeiro);
      expect(await totalMovimentacoes()).toBe(2);
    });

    it('recusa a chave usada em outro envio (409) e a chave malformada (400)', async () => {
      await enviar(ROTA, venda(), CHAVE);
      const outro = await enviar(ROTA, { ...venda(), pesoBrutoKg: 12000 }, CHAVE);
      expect(outro).toMatchObject({ status: 409, corpo: { codigo: 'CHAVE_IDEMPOTENCIA_REUTILIZADA' } });
      expect((await enviar(ROTA, venda(), 'curta')).status).toBe(400);
      expect((await enviar(ROTA, venda())).status).toBe(409); // sem chave, vale a regra de sempre
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('falha ao montar a resposta desfaz o lançamento', async () => {
      const leitura = vi
        .spyOn(CacambasService.prototype, 'buscarNaTransacao')
        .mockRejectedValueOnce(new Error('conexão perdida'));
      try {
        expect((await enviar(ROTA, venda(), CHAVE)).status).toBe(500);
      } finally {
        leitura.mockRestore();
      }
      expect(await totalMovimentacoes()).toBe(0);
      expect((await enviar(ROTA, venda(), CHAVE)).status).toBe(201);
    });
  });
});
