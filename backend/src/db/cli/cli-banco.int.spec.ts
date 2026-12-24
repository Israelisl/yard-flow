import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { gerarCodigoTotp, gerarSegredoTotp, protegerSegredoMfa, revelarSegredoMfa } from '../../modules/auth/mfa-totp';
import { hashSenha } from '../../modules/auth/senha';
import { cifrarSegredoEmpresa, decifrarSegredoEmpresa } from '../../modules/integracoes/sheets/cofre-cripto';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { mainMigrar } from '../migrar';
import { ROLE_MANUTENCAO, ROLE_RUNTIME, urlComoRole } from '../roles';
import { auditoria, empresas, integracoesEspelho, sessoes, suporteRegistros, usuarios } from '../schema';
import { mainFaxinaSessoes } from './faxina-sessoes';
import { mainProvisionarEmpresa } from './provisionar-empresa';
import { mainReativarEmpresa } from './reativar-empresa';
import { mainRecifrarCofre } from './recifrar-cofre';
import { mainRedefinirAdmin } from './redefinir-admin';
import { mainRoles } from './roles';
import { mainSuporteDono } from './suporte-dono';
import { mainSuspenderEmpresa } from './suspender-empresa';

const SENHA_APP = 'app_cli_int_2026';
const SENHA_MANUT = 'manut_cli_int_2026';

describe('CLIs compiladas de banco (integração ponta a ponta)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await banco?.encerrar();
  });

  it('criar-usuario exige troca em 72 h e MFA do ADMIN, e --redefinir revoga as sessões abertas com auditoria', async () => {
    const [emp] = await banco.db
      .insert(empresas)
      .values({ codigo: 'cli-usr', nome: 'Empresa Usuário', estado: 'ATIVA' })
      .returning();
    const rodar = async (...args: string[]) => {
      const comando = ['node_modules/tsx/dist/cli.mjs', 'src/db/criar-usuario.ts', '--empresa', 'cli-usr', ...args];
      const { stdout } = await promisify(execFile)(process.execPath, comando, {
        env: { ...process.env, DATABASE_URL: banco.url },
      });
      return /^ {2}(Yf#\S+)$/m.exec(stdout)![1];
    };
    const ler = async () => (await banco.db.select().from(usuarios).where(eq(usuarios.tenantId, emp.id)))[0];

    const senha1 = await rodar('--nome', 'Admin Local', '--email', 'admin@usr.local');
    const criado = await ler();
    expect(criado).toMatchObject({ perfil: 'ADMIN', trocaSenhaObrigatoria: true, mfaObrigatorio: true });
    expect(criado.senhaTemporariaExpiraEm!.getTime()).toBeGreaterThan(Date.now());

    await banco.db.update(usuarios).set({ trocaSenhaObrigatoria: false, senhaTemporariaExpiraEm: null });
    await banco.db.insert(sessoes).values({
      tenantId: emp.id,
      usuarioId: criado.id,
      tokenHash: 'c'.repeat(64),
      expiraEm: new Date(Date.now() + 3_600_000),
    });
    const senha2 = await rodar('--email', 'admin@usr.local', '--redefinir');

    const redefinido = await ler();
    expect(redefinido.senhaHash).not.toBe(criado.senhaHash);
    expect(redefinido.trocaSenhaObrigatoria).toBe(true);
    expect(redefinido.senhaTemporariaExpiraEm).not.toBeNull();
    expect((await banco.db.select().from(sessoes))[0].revogadaEm).not.toBeNull();

    const trilha = await banco.db.select().from(auditoria);
    expect(trilha.map((a) => a.acao).sort()).toEqual(['SENHA_RESETADA', 'USUARIO_CRIADO']);
    expect(JSON.stringify(trilha)).not.toContain(senha1);
    expect(JSON.stringify(trilha)).not.toContain(senha2);
  }, 60_000);

  it('cria roles, migra, provisiona empresa, autentica via yard_flow_app e executa suspensão/reativação/reset/faxina/suporte sem vazar senha temporária na auditoria', async () => {
    const envAdmin = {
      DATABASE_URL_MIGRACAO: banco.url,
      SENHA_ROLE_APP: SENHA_APP,
      SENHA_ROLE_MANUTENCAO: SENHA_MANUT,
    };

    await mainRoles([], envAdmin);
    await mainMigrar([], envAdmin);

    const linhasProv: string[] = [];
    await mainProvisionarEmpresa(
      [
        '--codigo',
        'cli-demo',
        '--nome',
        'Empresa CLI Demo',
        '--admin-nome',
        'Admin CLI',
        '--admin-email',
        'admin@cli.local',
        '--limite-usuarios',
        '15',
      ],
      envAdmin,
      (l) => linhasProv.push(l),
    );

    const linhaSenha = linhasProv.find((l) => l.includes('Senha temporária'));
    const senhaTemp = linhaSenha?.split(': ').at(-1)?.trim() ?? '';
    expect(senhaTemp.length).toBeGreaterThanOrEqual(12);

    // Senha temporária nunca aparece em auditoria
    const aud1 = await banco.db.select().from(auditoria);
    expect(JSON.stringify(aud1)).not.toContain(senhaTemp);

    // Login real usando role yard_flow_app
    const urlRuntime = urlComoRole(banco.url, ROLE_RUNTIME, SENHA_APP);
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'cli-demo', email: 'admin@cli.local', senha: senhaTemp }),
      });
      expect(login.status).toBe(200);
    } finally {
      await app.close();
    }

    const linhasSusp: string[] = [];
    await mainSuspenderEmpresa(
      ['--codigo', 'cli-demo', '--motivo', 'Teste de suspensão via CLI', '--confirmacao', 'SUSPENDER:cli-demo'],
      envAdmin,
      (l) => linhasSusp.push(l),
    );
    expect(linhasSusp[0]).toContain('Empresa suspensa');

    const linhasReat: string[] = [];
    await mainReativarEmpresa(['--codigo', 'cli-demo', '--motivo', 'Teste de reativação via CLI'], envAdmin, (l) =>
      linhasReat.push(l),
    );
    expect(linhasReat[0]).toContain('ATIVA');

    const linhasReset: string[] = [];
    await mainRedefinirAdmin(
      [
        '--codigo',
        'cli-demo',
        '--email',
        'admin@cli.local',
        '--motivo',
        'Teste de reset via CLI',
        '--confirmacao',
        'REDEFINIR_ADMIN:cli-demo:admin@cli.local',
        '--resetar-mfa',
      ],
      envAdmin,
      (l) => linhasReset.push(l),
    );
    const novaSenha =
      linhasReset
        .find((l) => l.includes('Nova senha temporária'))
        ?.split(': ')
        .at(-1)
        ?.trim() ?? '';
    expect(novaSenha.length).toBeGreaterThanOrEqual(12);
    expect(JSON.stringify(await banco.db.select().from(auditoria))).not.toContain(novaSenha);

    const linhasFaxina: string[] = [];
    await mainFaxinaSessoes(
      ['--dias', '30', '--lote', '100'],
      { DATABASE_URL_MANUTENCAO: urlComoRole(banco.url, ROLE_MANUTENCAO, SENHA_MANUT) },
      (l) => linhasFaxina.push(l),
    );
    expect(linhasFaxina[0]).toContain('Faxina concluída');

    // Faxina sem flags opcionais usa padrões
    await mainFaxinaSessoes([], { DATABASE_URL_MANUTENCAO: urlComoRole(banco.url, ROLE_MANUTENCAO, SENHA_MANUT) });

    // Provisionar sem --limite-usuarios usa limite padrão
    await mainProvisionarEmpresa(
      [
        '--codigo',
        'cli-padrao',
        '--nome',
        'Empresa Padrão',
        '--admin-nome',
        'Admin Padrão',
        '--admin-email',
        'admin@padrao.cli.local',
      ],
      envAdmin,
    );

    const linhasSuporte: string[] = [];
    await mainSuporteDono([], envAdmin, (l) => linhasSuporte.push(l));
    expect(linhasSuporte[0]).toBe('[]');

    const [emp] = await banco.db.select().from(empresas);
    const [usr] = await banco.db.select().from(usuarios);
    const [chamado] = await banco.db
      .insert(suporteRegistros)
      .values({
        tenantId: emp.id,
        autorUsuarioId: usr.id,
        tipo: 'SUPORTE',
        assunto: 'Teste CLI',
        mensagem: 'Mensagem de teste para reclassificação via CLI',
      })
      .returning();

    const linhasReclass: string[] = [];
    await mainSuporteDono(
      ['--acao', 'reclassificar', '--id', chamado.id, '--prioridade', 'URGENTE', '--motivo', 'Escalonado via CLI'],
      envAdmin,
      (l) => linhasReclass.push(l),
    );
    expect(linhasReclass[0]).toContain('URGENTE');

    await expect(mainSuporteDono(['--acao', 'invalida'], envAdmin)).rejects.toThrow(/Ação inválida/);
  });

  it('em banco vazio, executa migrar -> roles -> provisionar na ordem do guia e lê dados com yard_flow_app', async () => {
    const nomeBancoVazio = `yard_flow_bootstrap_vazio_${Date.now()}_test`;
    const urlAdmin = new URL(banco.url);
    urlAdmin.pathname = '/postgres';

    const poolAdmin = new Pool({ connectionString: urlAdmin.toString() });
    await poolAdmin.query(`CREATE DATABASE "${nomeBancoVazio}"`);
    const urlVazio = new URL(banco.url);
    urlVazio.pathname = `/${nomeBancoVazio}`;

    try {
      const envVazio = {
        DATABASE_URL_MIGRACAO: urlVazio.toString(),
        SENHA_ROLE_APP: SENHA_APP,
        SENHA_ROLE_MANUTENCAO: SENHA_MANUT,
      };

      // Ordem exata do guia: 1) migrar, 2) roles, 3) provisionar-empresa
      await mainMigrar([], envVazio);
      await mainRoles([], envVazio);

      const linhas: string[] = [];
      await mainProvisionarEmpresa(
        [
          '--codigo',
          'vazio-demo',
          '--nome',
          'Empresa Banco Vazio',
          '--admin-nome',
          'Admin Vazio',
          '--admin-email',
          'admin@vazio.local',
        ],
        envVazio,
        (l) => linhas.push(l),
      );
      const senhaTemp =
        linhas
          .find((l) => l.includes('Senha temporária'))
          ?.split(': ')
          .at(-1)
          ?.trim() ?? '';
      expect(senhaTemp.length).toBeGreaterThanOrEqual(12);

      // Conecta com yard_flow_app no banco recém-criado e valida leitura sob RLS
      const urlRuntimeVazio = urlComoRole(urlVazio.toString(), ROLE_RUNTIME, SENHA_APP);
      const poolRuntime = new Pool({ connectionString: urlRuntimeVazio });
      try {
        const empRes = await poolRuntime.query<{ id: string; codigo: string }>(
          `SELECT id, codigo FROM empresas WHERE codigo = 'vazio-demo'`,
        );
        expect(empRes.rows).toHaveLength(1);
        const tenantId = empRes.rows[0].id;

        // Sem contexto de tenant, RLS retorna 0 linhas em usuarios
        const semCtx = await poolRuntime.query(`SELECT id FROM usuarios`);
        expect(semCtx.rows).toHaveLength(0);

        // Com contexto da empresa, yard_flow_app lê o admin provisionado
        const client = await poolRuntime.connect();
        try {
          await client.query('BEGIN');
          await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
          const comCtx = await client.query<{ email: string; perfil: string }>(
            `SELECT email, perfil FROM usuarios WHERE email = 'admin@vazio.local'`,
          );
          await client.query('COMMIT');
          expect(comCtx.rows).toEqual([{ email: 'admin@vazio.local', perfil: 'ADMIN' }]);
        } finally {
          client.release();
        }
      } finally {
        await poolRuntime.end();
      }
    } finally {
      await poolAdmin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [nomeBancoVazio],
      );
      await poolAdmin.query(`DROP DATABASE IF EXISTS "${nomeBancoVazio}"`);
      await poolAdmin.end();
    }
  });
});

describe('CLI recifrar-cofre (integração)', () => {
  const V1 = { 1: 'ab'.repeat(32) };
  const V2 = { 2: 'cd'.repeat(32) };
  const SENHA = 'SenhaCofreForte123!';
  const CREDENCIAIS = JSON.stringify({ webhookUrl: 'https://exemplo.local/exec', segredo: 'tok-cofre-999' });
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let env: Record<string, string>;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await mainRoles([], {
      DATABASE_URL_MIGRACAO: banco.url,
      SENHA_ROLE_APP: SENHA_APP,
      SENHA_ROLE_MANUTENCAO: SENHA_MANUT,
    });
    env = { DATABASE_URL_MIGRACAO: banco.url, COFRE_CHAVE_V1: V1[1], COFRE_CHAVE_V2: V2[2] };
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await banco?.encerrar();
  });

  const rodar = async (args: string[] = [], ambiente: Record<string, string> = env) => {
    const linhas: string[] = [];
    let erro = '';
    await mainRecifrarCofre(args, ambiente, (l) => linhas.push(l)).catch((e: Error) => (erro = e.message));
    return { saida: linhas.join('\n'), erro };
  };

  const lerTudo = async () => ({
    usuarios: await banco.db.select().from(usuarios).orderBy(usuarios.id),
    integracoes: await banco.db.select().from(integracoesEspelho).orderBy(integracoesEspelho.tenantId),
    auditoria: await banco.db.select().from(auditoria),
  });

  /** Empresa ativa com MFA em V1 e outra, suspensa, com um segredo antigo em claro e um pendente em V1. */
  async function montarCofreV1() {
    const [ativa, suspensa] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'cofre-a', nome: 'Cofre A', estado: 'ATIVA' },
        { codigo: 'cofre-b', nome: 'Cofre B', estado: 'SUSPENSA' },
      ])
      .returning();
    const senhaHash = await hashSenha(SENHA);
    const criar = async (tenantId: string, email: string) => {
      const valores = { tenantId, nome: 'Admin Cofre', email, senhaHash, perfil: 'ADMIN' as const, mfaAtivo: true };
      return (await banco.db.insert(usuarios).values(valores).returning())[0];
    };
    const ana = await criar(ativa.id, 'ana@cofre.local');
    const bia = await criar(suspensa.id, 'bia@cofre.local');
    const segredos = { ana: gerarSegredoTotp(), bia: gerarSegredoTotp(), biaPendente: gerarSegredoTotp() };
    await banco.db
      .update(usuarios)
      .set({ mfaSegredo: protegerSegredoMfa(segredos.ana, ativa.id, ana.id, V1) })
      .where(eq(usuarios.id, ana.id));
    await banco.db
      .update(usuarios)
      .set({
        mfaSegredo: segredos.bia,
        mfaSegredoPendente: protegerSegredoMfa(segredos.biaPendente, suspensa.id, bia.id, V1),
      })
      .where(eq(usuarios.id, bia.id));
    for (const { id } of [ativa, suspensa]) {
      await banco.db
        .insert(integracoesEspelho)
        .values({ tenantId: id, ...cifrarSegredoEmpresa(CREDENCIAIS, id, V1[1], 1) });
    }
    return { ativa, suspensa, ana, bia, segredos };
  }

  it('recifra todas as empresas, o mesmo autenticador entra sem a V1 e a segunda execução altera 0', async () => {
    const { ativa, suspensa, ana, bia, segredos } = await montarCofreV1();

    const antes = await rodar(['--conferir']);
    expect(antes.saida).toContain('total=5, na V2=0, em versão antiga=4, em claro=1, ilegíveis=0');
    expect(antes.erro).toContain('não retire a COFRE_CHAVE_V1');

    const troca = await rodar();
    expect(troca).toEqual({
      saida: 'Cofre recifrado para a V2: segredos de MFA=3, integrações=2, empresas=2',
      erro: '',
    });

    const depois = await lerTudo();
    const [linhaAna, linhaBia] = depois.usuarios;
    expect(revelarSegredoMfa(linhaAna.mfaSegredo!, ativa.id, ana.id, V2)).toBe(segredos.ana);
    expect(revelarSegredoMfa(linhaBia.mfaSegredo!, suspensa.id, bia.id, V2)).toBe(segredos.bia);
    expect(revelarSegredoMfa(linhaBia.mfaSegredoPendente!, suspensa.id, bia.id, V2)).toBe(segredos.biaPendente);
    for (const i of depois.integracoes) expect(decifrarSegredoEmpresa(i, i.tenantId, V2)).toBe(CREDENCIAIS);
    expect(depois.auditoria.map((a) => [a.tenantId, a.acao, a.autorTipo]).sort()).toEqual(
      [ativa.id, suspensa.id].map((id) => [id, 'COFRE_RECIFRADO', 'DONO']).sort(),
    );

    // a V1 já saiu do ambiente
    const semV1 = { DATABASE_URL_MIGRACAO: banco.url, COFRE_CHAVE_V2: V2[2] };
    const prova = await rodar(['--conferir'], semV1);
    expect(prova.erro).toBe('');
    expect(prova.saida).toContain('total=5, na V2=5');

    const exposto = JSON.stringify([antes, troca, prova, depois.auditoria]);
    for (const proibido of [...Object.values(segredos), V1[1], V2[2], 'tok-cofre-999', '@cofre.local']) {
      expect(exposto).not.toContain(proibido);
    }

    const segunda = await rodar();
    expect(segunda.saida).toContain('segredos de MFA=0, integrações=0, empresas=0');
    expect(await lerTudo()).toEqual(depois);

    vi.stubEnv('COFRE_CHAVE_V1', '');
    vi.stubEnv('COFRE_CHAVE_V2', V2[2]);
    const { app, base } = await criarAppDeTeste(urlComoRole(banco.url, ROLE_RUNTIME, SENHA_APP));
    try {
      const postar = (rota: string, corpo: object, token?: string) =>
        fetch(`${base}/api/auth/${rota}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(corpo),
        });
      const login = await postar('login', { codigoEmpresa: 'cofre-a', email: 'ana@cofre.local', senha: SENHA });
      const { accessToken } = (await login.json()) as { accessToken: string };
      const mfa = await postar('mfa/verificar', { codigo: gerarCodigoTotp(segredos.ana) }, accessToken);
      expect(mfa.status).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('um registro ilegível no meio desfaz tudo e identifica o alvo sem expor o segredo', async () => {
    const { bia, segredos } = await montarCofreV1();
    await banco.db.update(usuarios).set({ mfaSegredoPendente: 'v1:AAAA:BBBB:CCCC' }).where(eq(usuarios.id, bia.id));
    const antes = await lerTudo();

    const { saida, erro } = await rodar();
    expect(saida).toBe('');
    expect(erro).toContain(`mfaSegredoPendente do usuário ${bia.id}`);
    expect(erro).not.toContain(segredos.bia);
    expect(await lerTudo()).toEqual(antes);
  });

  it('--conferir acusa segredo marcado como V2 que não abre com ela', async () => {
    const { bia } = await montarCofreV1();
    await rodar();
    await banco.db.update(usuarios).set({ mfaSegredo: 'v2:AAAA:BBBB:CCCC' }).where(eq(usuarios.id, bia.id));

    const { saida, erro } = await rodar(['--conferir']);
    expect(saida).toContain('na V2=4, em versão antiga=0, em claro=0, ilegíveis=1');
    expect(erro).toContain('não retire a COFRE_CHAVE_V1');
    // a releitura antes do commit também barra o que a troca pulou por já estar na V2
    expect((await rodar()).erro).toContain('releitura');
  });

  it('recusa a role restrita nos dois modos, em vez de ver zero linhas e aprovar', async () => {
    await montarCofreV1();
    const antes = await lerTudo();
    const restrito = { ...env, DATABASE_URL_MIGRACAO: urlComoRole(banco.url, ROLE_RUNTIME, SENHA_APP) };
    for (const args of [[], ['--conferir']]) {
      const { saida, erro } = await rodar(args, restrito);
      expect(saida).toBe('');
      expect(erro).toContain('BYPASSRLS');
    }
    expect(await lerTudo()).toEqual(antes);
  });
});
