import type { INestApplication } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, movimentacoes } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — correção de NF (HTTP, banco de testes)', () => {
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
  const ROTA = '/api/movimentacoes/correcao-nf';
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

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
  const correcao = (): Record<string, unknown> => ({ cacambaId: c.cacambas.naSub.id, pesoNfKg: 10800 });

  it('exige login', async () => {
    await bloquear();
    const r = await chamar('POST', ROTA, correcao(), false);
    expect(r.status).toBe(401);
    expect(await totalMovimentacoes()).toBe(1);
  });

  it('dentro da tolerância: registra a correção, libera a caçamba e avisa (201)', async () => {
    await bloquear();
    const r = await chamar('POST', ROTA, {
      ...correcao(),
      numeroNf: '  NF-1002  ',
      observacao: '   ',
      justificativa: '   ',
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'CORRECAO_NF',
      cacamba: { numero: 'R010' },
      localOrigem: null,
      localDestino: null,
      subcontratada: { nome: 'Subcontratada 1' },
      material: { nome: 'Material 1' },
      usuario: { id: c.usuario.id, nome: 'Administrador de Teste' }, // quem lança vem do login, não do corpo
      observacao: null, // texto só com espaços vale como não informado
      justificativa: null,
      taraKg: '2430.00', // a do retorno
      pesoBrutoKg: null, // a correção não pesa de novo
      pesoLiquidoKg: null,
      numeroNf: 'NF-1002', // espaços das pontas saem
      pesoNfKg: '10800.00',
      divergenciaPercentual: '1.85',
    });
    expect(r.corpo.cacamba).toMatchObject({
      numero: 'R010',
      statusCarga: 'CHEIA_P_VENDA',
      bloqueada: false,
      local: { nome: 'Pátio Misto' }, // liberar não muda de lugar
    });
    expect(r.corpo.avisos).toEqual([
      {
        codigo: 'CACAMBA_LIBERADA',
        mensagem: 'A divergência caiu para 1,85%, dentro da tolerância de 4,00%: a caçamba R010 foi liberada.',
      },
    ]);
  });

  it('acima da tolerância: aceita a correção, a caçamba continua bloqueada e avisa', async () => {
    await bloquear();
    const r = await chamar('POST', ROTA, {
      ...correcao(),
      pesoNfKg: 10500,
      justificativa: 'NF reemitida, mas o peso continua diferente',
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      pesoNfKg: '10500.00',
      divergenciaPercentual: '4.76',
      justificativa: 'NF reemitida, mas o peso continua diferente',
    });
    expect(r.corpo.cacamba).toMatchObject({ bloqueada: true });
    expect(r.corpo.avisos).toEqual([
      {
        codigo: 'CACAMBA_CONTINUA_BLOQUEADA',
        mensagem: 'A divergência é de 4,76%, ainda acima da tolerância de 4,00%: a caçamba R010 continua bloqueada.',
      },
    ]);
  });

  it('corrige em etapas: a segunda correção parte da NF que ficou vigente', async () => {
    await bloquear();
    await chamar('POST', ROTA, { ...correcao(), pesoNfKg: 10500, justificativa: 'Primeira tentativa' });

    const mesmoPeso = await chamar('POST', ROTA, { cacambaId: c.cacambas.naSub.id, numeroNf: 'NF-1003' });
    expect(mesmoPeso.status).toBe(422);
    expect(mesmoPeso.corpo).toMatchObject({ codigo: 'JUSTIFICATIVA_OBRIGATORIA' });

    const liberada = await chamar('POST', ROTA, { cacambaId: c.cacambas.naSub.id, pesoNfKg: 10900 });
    expect(liberada.status).toBe(201);
    expect(liberada.corpo.movimentacao).toMatchObject({
      numeroNf: 'NF-1001', // o número vigente continua o do retorno
      pesoNfKg: '10900.00',
      divergenciaPercentual: '0.92',
    });
    expect(liberada.corpo.cacamba.bloqueada).toBe(false);
  });

  it('o resto do sistema enxerga a caçamba liberada e o histórico da correção', async () => {
    await bloquear();
    await chamar('POST', ROTA, correcao());

    const cheias = await chamar('GET', '/api/cacambas?statusCarga=CHEIA_P_VENDA&busca=R010');
    expect(cheias.corpo).toHaveLength(1);
    expect(cheias.corpo[0]).toMatchObject({ numero: 'R010', bloqueada: false });

    const historico = await chamar('GET', '/api/movimentacoes?tipoOperacao=CORRECAO_NF');
    expect(historico.corpo).toHaveLength(1);
    expect(historico.corpo[0]).toMatchObject({
      cacamba: { numero: 'R010' },
      pesoNfKg: '10800.00',
      divergenciaPercentual: '1.85',
    });

    const retorno = await chamar('GET', '/api/movimentacoes?tipoOperacao=RETORNO_CHEIA');
    expect(retorno.corpo).toHaveLength(1);
    expect(retorno.corpo[0]).toMatchObject({ pesoNfKg: '10000.00', divergenciaPercentual: '10.00' });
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
        'id como texto',
        (b: Record<string, unknown>) => {
          b.cacambaId = '1';
        },
      ],
      [
        'id zero',
        (b: Record<string, unknown>) => {
          b.cacambaId = 0;
        },
      ],
      [
        'peso da NF como texto',
        (b: Record<string, unknown>) => {
          b.pesoNfKg = '10800';
        },
      ],
      [
        'peso da NF zero',
        (b: Record<string, unknown>) => {
          b.pesoNfKg = 0;
        },
      ],
      [
        'peso da NF negativo',
        (b: Record<string, unknown>) => {
          b.pesoNfKg = -1;
        },
      ],
      [
        'peso da NF com 3 casas decimais',
        (b: Record<string, unknown>) => {
          b.pesoNfKg = 10800.123;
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
          b.numeroNf = 1002;
        },
      ],
      [
        'peso bruto enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = 13430;
        },
      ],
      [
        'tara enviada pelo cliente',
        (b: Record<string, unknown>) => {
          b.taraKg = 2430;
        },
      ],
      [
        'divergência enviada pelo cliente',
        (b: Record<string, unknown>) => {
          b.divergenciaPercentual = 0;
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
      [
        'data sem fuso',
        (b: Record<string, unknown>) => {
          b.dataHora = '2026-10-30T10:00:00';
        },
      ],
      [
        'justificativa longa demais',
        (b: Record<string, unknown>) => {
          b.justificativa = 'x'.repeat(1001);
        },
      ],
    ])('%s', async (_nome, alterar) => {
      await bloquear();
      const corpo = correcao();
      alterar(corpo);
      const r = await chamar('POST', ROTA, corpo);
      expect(r.status).toBe(400);
      expect(await totalMovimentacoes()).toBe(1); // só o retorno que bloqueou
      const [cacamba] = await banco.db.select().from(cacambas).where(eq(cacambas.id, c.cacambas.naSub.id));
      expect(cacamba.bloqueada).toBe(true);
    });
  });

  describe('erros de regra trazem o código', () => {
    it('caçamba inexistente → 404', async () => {
      const r = await chamar('POST', ROTA, { ...correcao(), cacambaId: 99999 });
      expect(r.status).toBe(404);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ENCONTRADA', statusCode: 404 });
    });

    it('caçamba que não está bloqueada → 409', async () => {
      const r = await chamar('POST', ROTA, { ...correcao(), cacambaId: c.cacambas.r1.id });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_BLOQUEADA', statusCode: 409 });
      expect(r.corpo.message).toContain('não está bloqueada');
    });

    it('segunda correção depois da liberação → 409', async () => {
      await bloquear();
      expect((await chamar('POST', ROTA, correcao())).status).toBe(201);
      const r = await chamar('POST', ROTA, { ...correcao(), pesoNfKg: 10900 });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_BLOQUEADA' });
      expect(await totalMovimentacoes()).toBe(2);
    });

    it('nada para corrigir → 422, citando a NF atual', async () => {
      await bloquear();
      const r = await chamar('POST', ROTA, { cacambaId: c.cacambas.naSub.id, numeroNf: 'NF-1001', pesoNfKg: 10000 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'CORRECAO_SEM_ALTERACAO', statusCode: 422 });
      expect(r.corpo.message).toContain('NF-1001');
      expect(r.corpo.message).toContain('10.000,00');
    });

    it('corpo só com a caçamba → 422 (o que corrigir é regra de negócio)', async () => {
      await bloquear();
      const r = await chamar('POST', ROTA, { cacambaId: c.cacambas.naSub.id });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'CORRECAO_SEM_ALTERACAO' });
    });

    it('divergência ainda acima da tolerância sem justificativa → 422, citando os percentuais', async () => {
      await bloquear();
      const r = await chamar('POST', ROTA, { ...correcao(), pesoNfKg: 10500 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'JUSTIFICATIVA_OBRIGATORIA', statusCode: 422 });
      expect(r.corpo.message).toContain('4,76%');
      expect(r.corpo.message).toContain('4,00%');
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('data no futuro → 422', async () => {
      await bloquear();
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const r = await chamar('POST', ROTA, { ...correcao(), dataHora: amanha });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    });

    it('data anterior ao retorno → 422', async () => {
      await bloquear();
      const r = await chamar('POST', ROTA, { ...correcao(), dataHora: '2020-01-01T10:00:00Z' });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO' });
    });
  });
});
