import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { and, count, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import {
  cacambas,
  EMPRESA_DEMO_ID,
  empresas,
  locais,
  movimentacoes,
  programacoesColeta,
  transportadoras,
  usuarios,
} from './schema';

const OUTRA_EMPRESA_ID = '11111111-1111-4111-8111-111111111111';

describe('seed da empresa demo (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;

  const rodarSeed = (...args: string[]) =>
    promisify(execFile)(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'src/db/seed.ts', ...args], {
      env: { ...process.env, DATABASE_URL: banco.url },
    });

  const retrato = async () => ({
    cacambas: await banco.db.select().from(cacambas).orderBy(cacambas.id),
    movimentacoes: await banco.db.select().from(movimentacoes).orderBy(movimentacoes.id),
    programacoes: await banco.db.select().from(programacoesColeta).orderBy(programacoesColeta.id),
    usuarios: await banco.db.select().from(usuarios),
  });

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await banco.limpar();
    // mesmos nomes da demo em outra empresa: o seed não pode confundir os cadastros
    await banco.db.insert(empresas).values({ id: OUTRA_EMPRESA_ID, codigo: 'outra', nome: 'Outra Empresa' });
    await banco.db.insert(transportadoras).values({ tenantId: OUTRA_EMPRESA_ID, nome: 'Transportadora A' });
    await banco.db
      .insert(locais)
      .values({ tenantId: OUTRA_EMPRESA_ID, nome: 'Pátio Vazias', funcao: 'VAZIAS_GIRO' as const });
    await rodarSeed();
  }, 120_000);

  afterAll(async () => {
    await banco.limpar();
    await banco.encerrar();
  });

  it('cria 67 caçambas distribuídas por status, com bloqueadas, coletas e vendas sem NF', async () => {
    const porStatus = await banco.db
      .select({ status: cacambas.statusCarga, total: count() })
      .from(cacambas)
      .groupBy(cacambas.statusCarga);
    expect(Object.fromEntries(porStatus.map((s) => [s.status, s.total]))).toEqual({
      VAZIA: 15,
      EM_ENCHIMENTO: 32,
      CHEIA_P_VENDA: 13,
      COLETADA: 7,
    });
    expect(await banco.db.$count(cacambas, eq(cacambas.bloqueada, true))).toBe(3);

    const porProgramacao = await banco.db
      .select({ status: programacoesColeta.status, total: count() })
      .from(programacoesColeta)
      .groupBy(programacoesColeta.status);
    expect(Object.fromEntries(porProgramacao.map((s) => [s.status, s.total]))).toEqual({
      AGENDADA: 6,
      CONCLUIDA: 4,
      CANCELADA: 1,
    });

    const venda = eq(movimentacoes.tipoOperacao, 'VENDA_COLETA');
    expect(await banco.db.$count(movimentacoes, venda)).toBe(13);
    expect(await banco.db.$count(movimentacoes, and(venda, isNull(movimentacoes.numeroNf)))).toBe(5);
  });

  it('cobre todos os tipos de operação, sem data no futuro', async () => {
    const movs = await banco.db.select().from(movimentacoes);
    expect(new Set(movs.map((m) => m.tipoOperacao)).size).toBe(movimentacoes.tipoOperacao.enumValues.length);
    expect(movs.every((m) => m.dataHora < new Date() && m.criadoEm.getTime() === m.dataHora.getTime())).toBe(true);
  });

  it('o autor do histórico é um usuário inativo', async () => {
    const autores = await banco.db.select().from(usuarios);
    expect(autores).toHaveLength(1);
    expect(autores[0]).toMatchObject({ nome: 'Operador Demo', ativo: false, tenantId: EMPRESA_DEMO_ID });
  });

  it('rodar de novo não duplica nem altera nada', async () => {
    const antes = await retrato();
    await rodarSeed();
    expect(await retrato()).toEqual(antes);
  });

  it('recusa carregar o histórico em outra empresa e não toca nela', async () => {
    await expect(rodarSeed('--empresa', 'outra')).rejects.toMatchObject({
      stderr: expect.stringContaining('só pode ser carregado na empresa "demo"') as string,
    });
    expect(await banco.db.$count(cacambas, eq(cacambas.tenantId, OUTRA_EMPRESA_ID))).toBe(0);
    expect(await banco.db.$count(transportadoras, eq(transportadoras.tenantId, OUTRA_EMPRESA_ID))).toBe(1);
    expect(await banco.db.$count(locais, eq(locais.tenantId, OUTRA_EMPRESA_ID))).toBe(1);
  });

  it('desfaz tudo quando um passo do histórico falha', async () => {
    await banco.limpar();
    // se a fixa da troca já existia no banco, a caçamba que entraria na baia não tem quem substituir
    await rodarSeed();
    const [troca] = await banco.db.select().from(movimentacoes).where(eq(movimentacoes.tipoOperacao, 'TROCA_FIXA'));
    const [fixa] = await banco.db.select().from(cacambas).where(eq(cacambas.id, troca.cacambaId));
    await banco.limpar();
    await banco.db.insert(empresas).values({ id: EMPRESA_DEMO_ID, codigo: 'demo', nome: 'Empresa Demo' });
    const [dono] = await banco.db
      .insert(transportadoras)
      .values({ tenantId: EMPRESA_DEMO_ID, nome: 'Transportadora A' })
      .returning();
    const [local] = await banco.db
      .insert(locais)
      .values({ tenantId: EMPRESA_DEMO_ID, nome: 'Pátio Vazias', funcao: 'VAZIAS_GIRO' as const })
      .returning();
    await banco.db.insert(cacambas).values({
      tenantId: EMPRESA_DEMO_ID,
      numero: fixa.numero,
      tipoRecipiente: fixa.tipoRecipiente,
      perfilUso: fixa.perfilUso,
      taraPadraoKg: fixa.taraPadraoKg,
      proprietarioId: dono.id,
      localId: local.id,
      statusCarga: 'VAZIA',
    });

    await expect(rodarSeed()).rejects.toMatchObject({ stderr: expect.stringContaining(fixa.numero) as string });
    expect(await banco.db.$count(cacambas)).toBe(1);
    expect(await banco.db.$count(movimentacoes)).toBe(0);
    expect(await banco.db.$count(usuarios)).toBe(0);
  }, 60_000);
});
