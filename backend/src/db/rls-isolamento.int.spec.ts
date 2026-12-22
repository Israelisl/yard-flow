import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auditoria,
  cacambas,
  compradoras,
  configuracoesEmpresa,
  empresas,
  filaEspelhoPlanilha,
  integracoesEspelho,
  locais,
  materiais,
  motoristaPseudonimos,
  movimentacoes,
  programacoesColeta,
  sessoes,
  subcontratadas,
  suporteRegistros,
  transportadoras,
  usuarios,
} from './schema';
import {
  garantirRolesBanco,
  ROLE_MANUTENCAO,
  ROLE_RUNTIME,
  TABELAS_GLOBAIS_ALLOWLIST,
  TABELAS_NEGOCIO_COM_EXCLUSAO,
  TABELAS_NEGOCIO_RLS,
  urlComoRole,
} from './roles';
import { hashSenha } from '../modules/auth/senha';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';

// aspas e $$ na senha não podem escapar do bloco que cria as roles
const SENHA_RUNTIME_TESTE = "runtime$$'teste_rls_2026";
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_rls_2026';

describe('RLS e roles de banco (integração com role de runtime sem BYPASSRLS)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let poolRuntime: Pool;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME_TESTE, SENHA_MANUTENCAO_TESTE);
    poolRuntime = new Pool({
      connectionString: urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME_TESTE),
      max: 2,
    });
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await poolRuntime?.end();
    await banco?.encerrar();
  });

  async function popularDuasEmpresas() {
    const [empA, empB] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'rls-a', nome: 'Empresa RLS A', estado: 'ATIVA' },
        { codigo: 'rls-b', nome: 'Empresa RLS B', estado: 'ATIVA' },
      ])
      .returning();

    const senhaHash = await hashSenha('SenhaSegura123!');
    const [uA, uB] = await banco.db
      .insert(usuarios)
      .values([
        { tenantId: empA.id, nome: 'Admin A', email: 'admin@rls.local', senhaHash, perfil: 'ADMIN' },
        { tenantId: empB.id, nome: 'Admin B', email: 'admin@rls.local', senhaHash, perfil: 'ADMIN' },
      ])
      .returning();

    const [tA, tB] = await banco.db
      .insert(transportadoras)
      .values([
        { tenantId: empA.id, nome: 'Transp A' },
        { tenantId: empB.id, nome: 'Transp B' },
      ])
      .returning();

    const [compA, compB] = await banco.db
      .insert(compradoras)
      .values([
        { tenantId: empA.id, nome: 'Comp A', transportadoraId: tA.id },
        { tenantId: empB.id, nome: 'Comp B', transportadoraId: tB.id },
      ])
      .returning();

    const [matA, matB] = await banco.db
      .insert(materiais)
      .values([
        { tenantId: empA.id, nome: 'Mat A', compradoraId: compA.id },
        { tenantId: empB.id, nome: 'Mat B', compradoraId: compB.id },
      ])
      .returning();

    const [locA, locB] = await banco.db
      .insert(locais)
      .values([
        { tenantId: empA.id, nome: 'Local A', funcao: 'CHEIAS_VENDA' },
        { tenantId: empB.id, nome: 'Local B', funcao: 'CHEIAS_VENDA' },
      ])
      .returning();

    const [subA, subB] = await banco.db
      .insert(subcontratadas)
      .values([
        { tenantId: empA.id, nome: 'Sub A' },
        { tenantId: empB.id, nome: 'Sub B' },
      ])
      .returning();

    const [cacA, cacB] = await banco.db
      .insert(cacambas)
      .values([
        {
          tenantId: empA.id,
          numero: 'R001',
          tipoRecipiente: 'ROLL_ON_ECOLOGICA',
          perfilUso: 'GIRO_SUBCONTRATADA',
          taraPadraoKg: '2400.00',
          proprietarioId: tA.id,
          localId: locA.id,
          statusCarga: 'CHEIA_P_VENDA',
        },
        {
          tenantId: empB.id,
          numero: 'R001',
          tipoRecipiente: 'ROLL_ON_ECOLOGICA',
          perfilUso: 'GIRO_SUBCONTRATADA',
          taraPadraoKg: '2400.00',
          proprietarioId: tB.id,
          localId: locB.id,
          statusCarga: 'CHEIA_P_VENDA',
        },
      ])
      .returning();

    await banco.db.insert(movimentacoes).values([
      {
        tenantId: empA.id,
        tipoOperacao: 'MOVIMENTACAO_INTERNA',
        cacambaId: cacA.id,
        usuarioId: uA.id,
        taraKg: '2400.00',
      },
      {
        tenantId: empB.id,
        tipoOperacao: 'MOVIMENTACAO_INTERNA',
        cacambaId: cacB.id,
        usuarioId: uB.id,
        taraKg: '2400.00',
      },
    ]);

    await banco.db.insert(programacoesColeta).values([
      { tenantId: empA.id, dataPrevista: '2026-12-28', cacambaId: cacA.id, compradoraId: compA.id, criadoPorId: uA.id },
      { tenantId: empB.id, dataPrevista: '2026-12-28', cacambaId: cacB.id, compradoraId: compB.id, criadoPorId: uB.id },
    ]);

    await banco.db.insert(auditoria).values([
      {
        tenantId: empA.id,
        autorUsuarioId: uA.id,
        autorTipo: 'USUARIO',
        acao: 'TESTE_RLS',
        alvoTipo: 'cacamba',
        alvoId: String(cacA.id),
      },
      {
        tenantId: empB.id,
        autorUsuarioId: uB.id,
        autorTipo: 'USUARIO',
        acao: 'TESTE_RLS',
        alvoTipo: 'cacamba',
        alvoId: String(cacB.id),
      },
    ]);

    const expira = new Date(Date.now() + 3_600_000);
    await banco.db.insert(sessoes).values([
      { tenantId: empA.id, usuarioId: uA.id, tokenHash: 'a'.repeat(64), expiraEm: expira },
      { tenantId: empB.id, usuarioId: uB.id, tokenHash: 'b'.repeat(64), expiraEm: expira },
    ]);

    await banco.db.insert(configuracoesEmpresa).values([{ tenantId: empA.id }, { tenantId: empB.id }]);
    await banco.db.insert(motoristaPseudonimos).values([
      { tenantId: empA.id, chaveMotorista: 'motorista a', codigo: 1 },
      { tenantId: empB.id, chaveMotorista: 'motorista b', codigo: 1 },
    ]);
    await banco.db.insert(integracoesEspelho).values([
      { tenantId: empA.id, ativo: false, credenciaisCifradas: 'a', ivBase64: 'a', authTagBase64: 'a', keyVersion: 1 },
      { tenantId: empB.id, ativo: false, credenciaisCifradas: 'b', ivBase64: 'b', authTagBase64: 'b', keyVersion: 1 },
    ]);
    await banco.db.insert(filaEspelhoPlanilha).values([
      { tenantId: empA.id, evento: 'TESTE', payload: { ok: true } },
      { tenantId: empB.id, evento: 'TESTE', payload: { ok: true } },
    ]);
    await banco.db.insert(suporteRegistros).values([
      { tenantId: empA.id, autorUsuarioId: uA.id, tipo: 'SUPORTE', assunto: 'A', mensagem: 'Mensagem A' },
      { tenantId: empB.id, autorUsuarioId: uB.id, tipo: 'SUPORTE', assunto: 'B', mensagem: 'Mensagem B' },
    ]);

    return { empA, empB, uA, uB, tA, tB, compA, compB, matA, matB, locA, locB, subA, subB, cacA, cacB };
  }

  it('invariante SQL: toda tabela de public fora da allowlist global tem tenant_id, RLS, FORCE RLS e política ativa', async () => {
    const { rows } = await banco.pool.query<{
      tabela: string;
      rls: boolean;
      force_rls: boolean;
      tem_tenant_id: boolean;
      politicas: number;
    }>(`
      SELECT
        c.relname AS tabela,
        c.relrowsecurity AS rls,
        c.relforcerowsecurity AS force_rls,
        EXISTS (
          SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'tenant_id'
        ) AS tem_tenant_id,
        (SELECT count(*)::int FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS politicas
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);

    const globais = new Set<string>(TABELAS_GLOBAIS_ALLOWLIST);
    const encontradasNegocio: string[] = [];

    for (const row of rows) {
      if (globais.has(row.tabela)) continue;
      encontradasNegocio.push(row.tabela);
      expect(row.tem_tenant_id, `${row.tabela} precisa de tenant_id`).toBe(true);
      expect(row.rls, `${row.tabela} precisa de ENABLE ROW LEVEL SECURITY`).toBe(true);
      expect(row.force_rls, `${row.tabela} precisa de FORCE ROW LEVEL SECURITY`).toBe(true);
      expect(row.politicas, `${row.tabela} precisa de política RLS`).toBeGreaterThanOrEqual(1);
    }

    expect(encontradasNegocio.sort()).toEqual([...TABELAS_NEGOCIO_RLS].sort());
  });

  it('roles de runtime e manutenção não são superusuário nem possuem BYPASSRLS', async () => {
    const { rows } = await banco.pool.query<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>(
      `SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ($1, $2)`,
      [ROLE_RUNTIME, ROLE_MANUTENCAO],
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.rolsuper).toBe(false);
      expect(r.rolbypassrls).toBe(false);
    }
  });

  it('role de runtime só tem DELETE nos cadastros e no contador de tentativas de login', async () => {
    const res = await banco.pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.role_table_grants
       WHERE grantee = $1 AND privilege_type = 'DELETE' ORDER BY table_name`,
      [ROLE_RUNTIME],
    );
    expect(res.rows.map((r) => r.table_name)).toEqual([...TABELAS_NEGOCIO_COM_EXCLUSAO, 'tentativas_login'].sort());
  });

  it('role de runtime sem app.tenant_id lê zero linhas em todas as 9 tabelas (inclusive usuarios) e não consegue alterar DDL nem políticas', async () => {
    await popularDuasEmpresas();

    for (const tabela of TABELAS_NEGOCIO_RLS) {
      const res = await poolRuntime.query(`SELECT count(*)::int AS total FROM "public"."${tabela}"`);
      expect(res.rows[0].total, `${tabela} vazou sem contexto`).toBe(0);
    }

    // Pode consultar `empresas` para resolução de login por código, mas não pode inserir/alterar
    const resEmp = await poolRuntime.query(`SELECT codigo FROM "public"."empresas" ORDER BY codigo`);
    expect(resEmp.rows.map((r: { codigo: string }) => r.codigo)).toEqual(['rls-a', 'rls-b']);
    await expect(
      poolRuntime.query(`INSERT INTO "public"."empresas" (codigo, nome) VALUES ('hacker', 'X')`),
    ).rejects.toMatchObject({ code: '42501' });

    // Não consegue desabilitar RLS nem criar tabela
    await expect(poolRuntime.query(`ALTER TABLE "public"."usuarios" DISABLE ROW LEVEL SECURITY`)).rejects.toMatchObject(
      {
        code: '42501',
      },
    );
    await expect(poolRuntime.query(`CREATE TABLE "public"."tabela_indevida" (id int)`)).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('com set_config local, role de runtime vê apenas linhas da empresa ativa, bloqueia escrita cruzada e limpa contexto após commit/rollback', async () => {
    const { empA, empB, locB } = await popularDuasEmpresas();
    const client = await poolRuntime.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [empA.id]);

      // Consulta sem WHERE devolve somente as linhas da empresa A em todas as 9 tabelas
      for (const tabela of TABELAS_NEGOCIO_RLS) {
        const res = await client.query<{ tenant_id: string }>(`SELECT tenant_id FROM "public"."${tabela}"`);
        expect(res.rows.length, `${tabela} deveria ter 1 linha da empresa A`).toBe(1);
        expect(res.rows[0].tenant_id).toBe(empA.id);
      }

      // Tentativa de inserir linha para empresa B dentro do contexto da empresa A falha por RLS (42501)
      await expect(
        client.query(`INSERT INTO "public"."locais" (tenant_id, nome, funcao) VALUES ($1, 'Invasao', 'MISTO')`, [
          empB.id,
        ]),
      ).rejects.toMatchObject({ code: '42501' });

      await client.query('ROLLBACK');

      // Após ROLLBACK na mesma conexão do pool, contexto sumiu e volta a ler zero linhas
      const aposRollback = await client.query(`SELECT count(*)::int AS total FROM "public"."usuarios"`);
      expect(aposRollback.rows[0].total).toBe(0);

      // UPDATE na linha da empresa B a partir do contexto da empresa A não afeta nenhuma linha
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [empA.id]);
      const upd = await client.query(`UPDATE "public"."locais" SET nome = 'Alterado' WHERE id = $1`, [locB.id]);
      expect(upd.rowCount).toBe(0);
      await client.query('COMMIT');

      // Após COMMIT na mesma conexão do pool, contexto sumiu e volta a ler zero linhas
      const aposCommit = await client.query(`SELECT count(*)::int AS total FROM "public"."locais"`);
      expect(aposCommit.rows[0].total).toBe(0);
    } finally {
      client.release();
    }
  });
});
