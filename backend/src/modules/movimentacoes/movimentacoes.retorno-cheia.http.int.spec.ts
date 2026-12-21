import type { INestApplication } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, movimentacoes } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — retorno cheia (HTTP, banco de testes)', () => {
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
    // o usuário volta com o mesmo id e a mesma senha, então o token continua valendo
    await banco.limpar();
    c = await criarCenario(banco.db);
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
  const ROTA = '/api/movimentacoes/retorno-cheia';
  /** A R010 (tara 2.430 kg, na subcontratada 1) volta com líquido de 10.000 kg, igual ao da NF. */
  const retorno = (): Record<string, unknown> => ({
    cacambaId: c.cacambas.naSub.id,
    pesoBrutoKg: 12430,
    numeroNf: 'NF-1001',
    pesoNfKg: 10000,
    localDestinoId: c.locais.cheias.id,
  });
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

  it('exige login', async () => {
    const r = await chamar('POST', ROTA, retorno(), false);
    expect(r.status).toBe(401);
    expect(await totalMovimentacoes()).toBe(0);
  });

  it('registra o retorno e devolve a movimentação, a caçamba atualizada e os avisos (201)', async () => {
    const r = await chamar('POST', ROTA, {
      ...retorno(),
      motorista: '  José da Silva  ',
      numeroNf: '  NF-1001  ',
      observacao: '   ',
      justificativa: '   ',
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'RETORNO_CHEIA',
      cacamba: { numero: 'R010' },
      localOrigem: null,
      localDestino: { nome: 'Pátio Cheias' },
      subcontratada: { nome: 'Subcontratada 1' },
      material: { nome: 'Material 1' },
      usuario: { id: c.usuario.id, nome: 'Administrador de Teste' }, // quem lança vem do login, não do corpo
      motorista: 'José da Silva', // espaços das pontas saem
      observacao: null, // texto só com espaços vale como não informado
      justificativa: null,
      taraKg: '2430.00',
      pesoBrutoKg: '12430.00',
      pesoLiquidoKg: '10000.00',
      numeroNf: 'NF-1001',
      pesoNfKg: '10000.00',
      divergenciaPercentual: '0.00',
    });
    expect(r.corpo.cacamba).toMatchObject({
      numero: 'R010',
      statusCarga: 'CHEIA_P_VENDA',
      bloqueada: false,
      local: { nome: 'Pátio Cheias' },
      subcontratada: null,
      materialAtual: { nome: 'Material 1' },
    });
    expect(r.corpo.avisos).toEqual([]);
  });

  it('divergência acima da tolerância: bloqueia a caçamba, manda para o misto e avisa', async () => {
    const { localDestinoId: _, ...semLocal } = retorno();
    const r = await chamar('POST', ROTA, {
      ...semLocal,
      pesoBrutoKg: 13000,
      justificativa: 'NF da subcontratada com peso errado',
    });

    expect(r.status).toBe(201);
    expect(r.corpo.movimentacao).toMatchObject({
      divergenciaPercentual: '5.70',
      justificativa: 'NF da subcontratada com peso errado',
      localDestino: { nome: 'Pátio Misto' },
    });
    expect(r.corpo.cacamba).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', bloqueada: true });
    expect(r.corpo.avisos).toEqual([
      {
        codigo: 'CACAMBA_BLOQUEADA',
        mensagem:
          'A divergência de 5,70% passou da tolerância de 4,00%: a caçamba R010 ficou bloqueada até a correção da NF.',
      },
    ]);
  });

  it('material diferente do da saída vem como aviso', async () => {
    const r = await chamar('POST', ROTA, { ...retorno(), materialId: c.materiais.material1Contaminado.id });
    expect(r.status).toBe(201);
    expect(r.corpo.avisos).toEqual([
      {
        codigo: 'MATERIAL_DIFERENTE_DA_SAIDA',
        mensagem: 'A caçamba saiu com Material 1 e voltou com Material 1 Contaminado.',
      },
    ]);
  });

  it('o resto do sistema enxerga a caçamba cheia, e a bloqueada aparece como bloqueada', async () => {
    await chamar('POST', ROTA, { ...retorno(), pesoBrutoKg: 13000, justificativa: 'NF errada' });

    const estoque = await chamar('GET', '/api/dashboard/subcontratadas');
    const sub1 = estoque.corpo.subcontratadas.find((s: { nome: string }) => s.nome === 'Subcontratada 1');
    expect(sub1).toBeUndefined(); // a R010 era a única da subcontratada 1; ela saiu de lá

    const cheias = await chamar('GET', '/api/cacambas?statusCarga=CHEIA_P_VENDA&busca=R010');
    expect(cheias.corpo).toHaveLength(1);
    expect(cheias.corpo[0]).toMatchObject({ numero: 'R010', bloqueada: true });

    const historico = await chamar('GET', '/api/movimentacoes?tipoOperacao=RETORNO_CHEIA');
    expect(historico.corpo).toHaveLength(1);
    expect(historico.corpo[0]).toMatchObject({ cacamba: { numero: 'R010' }, divergenciaPercentual: '5.70' });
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
        'sem peso bruto',
        (b: Record<string, unknown>) => {
          delete b.pesoBrutoKg;
        },
      ],
      [
        'sem número da NF',
        (b: Record<string, unknown>) => {
          delete b.numeroNf;
        },
      ],
      [
        'NF só com espaços',
        (b: Record<string, unknown>) => {
          b.numeroNf = '   ';
        },
      ],
      [
        'NF nula',
        (b: Record<string, unknown>) => {
          b.numeroNf = null;
        },
      ],
      [
        'sem peso da NF',
        (b: Record<string, unknown>) => {
          delete b.pesoNfKg;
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
        'local como texto',
        (b: Record<string, unknown>) => {
          b.localDestinoId = '3';
        },
      ],
      [
        'material zero',
        (b: Record<string, unknown>) => {
          b.materialId = 0;
        },
      ],
      [
        'peso bruto como texto',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = '12430';
        },
      ],
      [
        'peso bruto zero',
        (b: Record<string, unknown>) => {
          b.pesoBrutoKg = 0;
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
          b.pesoNfKg = 10000.123;
        },
      ],
      [
        'tara negativa',
        (b: Record<string, unknown>) => {
          b.taraKg = -5;
        },
      ],
      [
        'líquido enviado pelo cliente',
        (b: Record<string, unknown>) => {
          b.pesoLiquidoKg = 10000;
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
      [
        'NF longa demais',
        (b: Record<string, unknown>) => {
          b.numeroNf = 'x'.repeat(51);
        },
      ],
    ])('%s', async (_nome, alterar) => {
      const corpo = retorno();
      alterar(corpo);
      const r = await chamar('POST', ROTA, corpo);
      expect(r.status).toBe(400);
      expect(await totalMovimentacoes()).toBe(0);
    });
  });

  describe('erros de regra trazem o código', () => {
    it('caçamba inexistente → 404', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), cacambaId: 99999 });
      expect(r.status).toBe(404);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ENCONTRADA', statusCode: 404 });
    });

    it('caçamba que não está na subcontratada → 409', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), cacambaId: c.cacambas.r1.id });
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA', statusCode: 409 });
      expect(r.corpo.message).toContain('vazia');
    });

    it('segundo retorno da mesma caçamba → 409', async () => {
      expect((await chamar('POST', ROTA, retorno())).status).toBe(201);
      const r = await chamar('POST', ROTA, retorno());
      expect(r.status).toBe(409);
      expect(r.corpo).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA' });
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('divergência sem justificativa → 422, citando os percentuais', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), pesoBrutoKg: 13000 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'JUSTIFICATIVA_OBRIGATORIA', statusCode: 422 });
      expect(r.corpo.message).toContain('5,70%');
      expect(r.corpo.message).toContain('4,00%');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('sem local de destino, dentro da tolerância → 422', async () => {
      const { localDestinoId: _, ...semLocal } = retorno();
      const r = await chamar('POST', ROTA, semLocal);
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'LOCAL_DESTINO_OBRIGATORIO' });
    });

    it('local inexistente → 422; local que não recebe cheia → 422', async () => {
      const inexistente = await chamar('POST', ROTA, { ...retorno(), localDestinoId: 99999 });
      expect(inexistente.status).toBe(422);
      expect(inexistente.corpo).toMatchObject({ codigo: 'LOCAL_NAO_ENCONTRADO' });

      const fixas = await chamar('POST', ROTA, { ...retorno(), localDestinoId: c.locais.fixas.id });
      expect(fixas.status).toBe(422);
      expect(fixas.corpo).toMatchObject({ codigo: 'LOCAL_NAO_RECEBE_CHEIA' });
    });

    it('caçamba sem material e sem material informado → 422', async () => {
      await banco.db.update(cacambas).set({ materialAtualId: null }).where(eq(cacambas.id, c.cacambas.naSub.id));
      const r = await chamar('POST', ROTA, retorno());
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'MATERIAL_OBRIGATORIO' });

      const informado = await chamar('POST', ROTA, { ...retorno(), materialId: c.materiais.material1.id });
      expect(informado.status).toBe(201);
    });

    it('material de outro proprietário → 422', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), materialId: c.materiais.material3.id });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'MATERIAL_DE_OUTRO_PROPRIETARIO' });
    });

    it('peso bruto que não passa da tara → 422', async () => {
      const r = await chamar('POST', ROTA, { ...retorno(), pesoBrutoKg: 2430 });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'PESO_LIQUIDO_INVALIDO' });
      expect(r.corpo.message).toContain('2.430,00');
    });

    it('data no futuro → 422', async () => {
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const r = await chamar('POST', ROTA, { ...retorno(), dataHora: amanha });
      expect(r.status).toBe(422);
      expect(r.corpo).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    });
  });
});
