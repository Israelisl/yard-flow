import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMPRESA_DEMO_CODIGO, EMPRESA_DEMO_ID, empresas, transportadoras } from '../db/schema';
import { abrirBancoDeTeste } from './banco-teste';

describe('banco de testes (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
  });

  afterAll(async () => {
    await banco.encerrar();
  });

  it('está num banco terminado em _test, diferente do banco real', async () => {
    const { rows } = await banco.pool.query('SELECT current_database() AS nome');
    expect(rows[0].nome).toMatch(/_test$/);
    expect(rows[0].nome).not.toBe(new URL(process.env.DATABASE_URL!).pathname.slice(1));
  });

  it('aplicou as migrações (todas as tabelas existem)', async () => {
    const { rows } = await banco.pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const nomes = rows.map((r) => r.table_name);
    for (const tabela of [
      'transportadoras',
      'compradoras',
      'materiais',
      'locais',
      'subcontratadas',
      'usuarios',
      'cacambas',
      'movimentacoes',
    ]) {
      expect(nomes).toContain(tabela);
    }
  });

  it('limpar() apaga os dados e reinicia os ids', async () => {
    await banco.limpar();
    await banco.db
      .insert(empresas)
      .values({ id: EMPRESA_DEMO_ID, codigo: EMPRESA_DEMO_CODIGO, nome: 'Empresa Demo', estado: 'ATIVA' });
    const [primeira] = await banco.db
      .insert(transportadoras)
      .values({ tenantId: EMPRESA_DEMO_ID, nome: 'Teste A' })
      .returning();
    expect(primeira.id).toBe(1);

    await banco.limpar();
    const todas = await banco.db.select().from(transportadoras);
    expect(todas).toHaveLength(0);

    await banco.db
      .insert(empresas)
      .values({ id: EMPRESA_DEMO_ID, codigo: EMPRESA_DEMO_CODIGO, nome: 'Empresa Demo', estado: 'ATIVA' });
    const [outra] = await banco.db
      .insert(transportadoras)
      .values({ tenantId: EMPRESA_DEMO_ID, nome: 'Teste B' })
      .returning();
    expect(outra.id).toBe(1); // RESTART IDENTITY
    await banco.limpar();
  });
});
