import type { INestApplication } from '@nestjs/common';
import { count } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { movimentacoes } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — saída vazia (HTTP, banco de testes)', () => {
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
  const saida = () => ({
    cacambaId: c.cacambas.r1.id,
    subcontratadaId: c.subcontratadas.sub1.id,
    materialId: c.materiais.material1.id,
  });
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

  it('exige login', async () => {
    const r = await chamar('POST', '/api/movimentacoes/saida-vazia', saida(), false);
    expect(r.status).toBe(401);
    expect((await chamar('GET', '/api/movimentacoes', undefined, false)).status).toBe(401);
    expect(await totalMovimentacoes()).toBe(0);
  });

  it('registra a saída e devolve a movimentação e a caçamba atualizada (201)', async () => {
    const r = await chamar('POST', '/api/movimentacoes/saida-vazia', {
      ...saida(),
      motorista: '  José da Silva  ',
      observacao: '   ',
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'SAIDA_VAZIA',
      cacamba: { numero: 'R001' },
      localOrigem: { nome: 'Pátio Vazias' },
      subcontratada: { nome: 'Subcontratada 1' },
      material: { nome: 'Material 1' },
      usuario: { nome: 'Administrador de Teste' },
      motorista: 'José da Silva', // espaços das pontas saem
      observacao: null, // texto só com espaços vale como não informado
      taraKg: '2400.00',
    });
    expect(r.corpo.cacamba).toMatchObject({
      numero: 'R001',
      statusCarga: 'EM_ENCHIMENTO',
      local: null,
      subcontratada: { nome: 'Subcontratada 1' },
      materialAtual: { nome: 'Material 1' },
    });
  });

  it('o resto do sistema enxerga a caçamba na subcontratada', async () => {
    await chamar('POST', '/api/movimentacoes/saida-vazia', saida());

    const estoque = await chamar('GET', '/api/dashboard/subcontratadas');
    const sub1 = estoque.corpo.subcontratadas.find((s: { nome: string }) => s.nome === 'Subcontratada 1');
    expect(sub1.total).toBe(2);
    const material1 = sub1.materiais.find((m: { material: string }) => m.material === 'Material 1');
    expect(material1.cacambas).toEqual(['R001', 'R010']);

    const emEnchimento = await chamar('GET', '/api/cacambas?statusCarga=EM_ENCHIMENTO&busca=R001');
    expect(emEnchimento.corpo).toHaveLength(1);
  });

  describe('corpo inválido → 400, sem gravar nada', () => {
    it.each([
      [
        'sem material',
        (b: Record<string, unknown>) => {
          delete b.materialId;
        },
      ],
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
        'id como texto',
        (b: Record<string, unknown>) => {
          b.cacambaId = '1';
        },
      ],
      [
        'id zero',
        (b: Record<string, unknown>) => {
          b.materialId = 0;
        },
      ],
      [
        'campo desconhecido',
        (b: Record<string, unknown>) => {
          b.status = 'CHEIA_P_VENDA';
        },
      ],
      [
        'tara negativa',
        (b: Record<string, unknown>) => {
          b.taraKg = -5;
        },
      ],
      [
        'tara com 3 casas decimais',
        (b: Record<string, unknown>) => {
          b.taraKg = 2400.123;
        },
      ],
      [
        'tara como texto',
        (b: Record<string, unknown>) => {
          b.taraKg = '2400';
        },
      ],
      [
        'data sem fuso',
        (b: Record<string, unknown>) => {
          b.dataHora = '2026-10-30T10:00:00';
        },
      ],
      [
        'data inexistente',
        (b: Record<string, unknown>) => {
          b.dataHora = '2026-02-31T10:00:00Z';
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
    ])('%s', async (_nome, alterar) => {
      const corpo: Record<string, unknown> = { ...saida() };
      alterar(corpo);
      const r = await chamar('POST', '/api/movimentacoes/saida-vazia', corpo);
      expect(r.status).toBe(400);
      expect(await totalMovimentacoes()).toBe(0);
    });
  });

  describe('erros de regra trazem o código', () => {
    it('caçamba inexistente → 404', async () => {
      const r = await chamar('POST', '/api/movimentacoes/saida-vazia', { ...saida(), cacambaId: 99999 });
      expect(r.status).toBe(404);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ENCONTRADA', statusCode: 404 });
    });

    it('segunda saída da mesma caçamba → 409', async () => {
      expect((await chamar('POST', '/api/movimentacoes/saida-vazia', saida())).status).toBe(201);
      const r = await chamar('POST', '/api/movimentacoes/saida-vazia', saida());
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_JA_NA_SUBCONTRATADA', statusCode: 409 });
      expect(r.corpo.message).toContain('Subcontratada 1');
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('caçamba somente-fixa → 422', async () => {
      const r = await chamar('POST', '/api/movimentacoes/saida-vazia', { ...saida(), cacambaId: c.cacambas.fixa.id });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_SOMENTE_FIXA', statusCode: 422 });
    });

    it('material de compradora que não atende o proprietário → 422', async () => {
      const r = await chamar('POST', '/api/movimentacoes/saida-vazia', {
        ...saida(),
        materialId: c.materiais.material3.id,
      });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('MATERIAL_DE_OUTRO_PROPRIETARIO');
    });

    it('subcontratada inexistente → 422', async () => {
      const r = await chamar('POST', '/api/movimentacoes/saida-vazia', { ...saida(), subcontratadaId: 99999 });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('SUBCONTRATADA_NAO_ENCONTRADA');
    });
  });

  describe('GET /api/movimentacoes', () => {
    it('lista o histórico e aceita filtros', async () => {
      await chamar('POST', '/api/movimentacoes/saida-vazia', { ...saida(), dataHora: '2026-10-30T10:00:00-03:00' });
      await chamar('POST', '/api/movimentacoes/saida-vazia', {
        ...saida(),
        cacambaId: c.cacambas.r2.id,
        dataHora: '2026-10-30T11:00:00-03:00',
      });

      const todas = await chamar('GET', '/api/movimentacoes');
      expect(todas.status).toBe(200);
      expect(todas.corpo.map((m: { cacamba: { numero: string } }) => m.cacamba.numero)).toEqual(['R002', 'R001']);

      const daR1 = await chamar('GET', `/api/movimentacoes?cacambaId=${c.cacambas.r1.id}&tipoOperacao=SAIDA_VAZIA`);
      expect(daR1.corpo).toHaveLength(1);
      expect(daR1.corpo[0].dataHora).toBe('2026-10-30T13:00:00.000Z'); // 10h em Brasília = 13h UTC
    });

    it.each([
      ['limite zero', 'limite=0'],
      ['limite acima do máximo', 'limite=201'],
      ['deslocamento negativo', 'deslocamento=-1'],
      ['tipo de operação inexistente', 'tipoOperacao=VOO'],
      ['filtro desconhecido', 'cor=azul'],
    ])('recusa %s com 400', async (_nome, consulta) => {
      expect((await chamar('GET', `/api/movimentacoes?${consulta}`)).status).toBe(400);
    });
  });
});
