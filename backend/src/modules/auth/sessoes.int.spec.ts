import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { limparSessoesAntigas } from '../../db/faxina-sessoes';
import { garantirRolesBanco, ROLE_MANUTENCAO, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import { auditoria, empresas, sessoes, usuarios } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { MSG_SESSAO_INVALIDA } from './auth.service';
import { hashSenha } from './senha';
import { hashTokenSessao, TAMANHO_TOKEN_SESSAO } from './sessao-token';

const SENHA_RUNTIME_TESTE = 'runtime_teste_sessoes_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_sessoes_2026';

describe('Sessões revogáveis, expirações, TRUST_PROXY e faxina em lotes (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let urlRuntime: string;
  let poolManutencao: Pool;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME_TESTE, SENHA_MANUTENCAO_TESTE);
    urlRuntime = urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME_TESTE);
    poolManutencao = new Pool({
      connectionString: urlComoRole(banco.url, ROLE_MANUTENCAO, SENHA_MANUTENCAO_TESTE),
      max: 2,
    });
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await poolManutencao?.end();
    await banco?.encerrar();
  });

  it('grava apenas SHA-256 do token, recusa prefixo forjado de outra empresa e revoga sessões na troca de senha e logout', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'ses-a', nome: 'Sessao A', estado: 'ATIVA' },
          { codigo: 'ses-b', nome: 'Sessao B', estado: 'ATIVA' },
        ])
        .returning();

      const senhaInicial = 'SenhaInicialSegura123!';
      const hash = await hashSenha(senhaInicial);
      await banco.db.insert(usuarios).values({
        tenantId: empA.id,
        nome: 'Operador A',
        email: 'op@ses.local',
        senhaHash: hash,
        perfil: 'ADMIN',
      });

      const login1 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'ses-a', email: 'op@ses.local', senha: senhaInicial }),
      });
      expect(login1.status).toBe(200);
      const { accessToken: token1 } = (await login1.json()) as { accessToken: string };
      expect(token1).toHaveLength(TAMANHO_TOKEN_SESSAO);
      expect(token1.startsWith(`${empA.id}.`)).toBe(true);

      // Banco guarda apenas SHA-256, nunca o token em claro
      const linhasSessao = await banco.db.select().from(sessoes);
      expect(linhasSessao).toHaveLength(1);
      expect(linhasSessao[0].tokenHash).toBe(hashTokenSessao(token1));
      expect(linhasSessao[0].tokenHash).not.toBe(token1);

      // Prefixo forjado (tenant_B.<segredo_valido_da_A>) devolve o mesmo 401 genérico
      const segredoA = token1.split('.')[1];
      const tokenForjado = `${empB.id}.${segredoA}`;
      const resForjado = await fetch(`${base}/api/auth/me`, {
        headers: { authorization: `Bearer ${tokenForjado}` },
      });
      expect(resForjado.status).toBe(401);
      expect(((await resForjado.json()) as { message: string }).message).toBe(MSG_SESSAO_INVALIDA);

      // Abre uma segunda sessão do mesmo usuário
      const login2 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'ses-a', email: 'op@ses.local', senha: senhaInicial }),
      });
      const { accessToken: token2 } = (await login2.json()) as { accessToken: string };

      // Trocar senha revoga TODAS as sessões antigas (token1 e token2) e devolve token3 válido
      const resTroca = await fetch(`${base}/api/auth/trocar-senha`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ senhaAtual: senhaInicial, novaSenha: 'NovaSenhaSuperForte456!' }),
      });
      expect(resTroca.status).toBe(200);
      const { accessToken: token3 } = (await resTroca.json()) as { accessToken: string };

      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token1}` } })).status).toBe(401);
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token2}` } })).status).toBe(401);
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token3}` } })).status).toBe(200);

      // Logout revoga token3 no servidor
      const resLogout = await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(resLogout.status).toBe(200);
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token3}` } })).status).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('login continua válido quando o relógio do banco está atrasado em relação ao da API', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      // simula o banco 6h atrasado: é o que o DEFAULT now() gravaria
      await banco.pool.query(
        "ALTER TABLE sessoes ALTER COLUMN criada_em SET DEFAULT now() - interval '6 hours', " +
          "ALTER COLUMN ultimo_acesso_em SET DEFAULT now() - interval '6 hours'",
      );
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'relogio-a', nome: 'Relogio A', estado: 'ATIVA' })
        .returning();
      const senha = 'SenhaRelogio123!';
      await banco.db.insert(usuarios).values({
        tenantId: emp.id,
        nome: 'Operador Relogio',
        email: 'relogio@ses.local',
        senhaHash: await hashSenha(senha),
        perfil: 'ADMIN',
      });

      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'relogio-a', email: 'relogio@ses.local', senha }),
      });
      const { accessToken } = (await login.json()) as { accessToken: string };
      const me = await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${accessToken}` } });
      expect(me.status).toBe(200);

      const [sessao] = await banco.db.select().from(sessoes);
      expect(Math.abs(Date.now() - sessao.criadaEm.getTime())).toBeLessThan(60_000);
    } finally {
      await banco.pool.query(
        'ALTER TABLE sessoes ALTER COLUMN criada_em SET DEFAULT now(), ALTER COLUMN ultimo_acesso_em SET DEFAULT now()',
      );
      await app.close();
    }
  });

  it('aplica throttle de 60s em ultimo_acesso_em, expiração por inatividade e expiração absoluta', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'exp-a', nome: 'Exp A', estado: 'ATIVA' })
        .returning();
      const senha = 'SenhaExpiracao123!';
      await banco.db.insert(usuarios).values({
        tenantId: emp.id,
        nome: 'Operador Exp',
        email: 'exp@ses.local',
        senhaHash: await hashSenha(senha),
        perfil: 'ADMIN',
      });

      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'exp-a', email: 'exp@ses.local', senha }),
      });
      const { accessToken } = (await login.json()) as { accessToken: string };
      const [sessaoInicial] = await banco.db.select().from(sessoes);

      // Chamada imediata (< 60s) NÃO reescreve ultimo_acesso_em
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${accessToken}` } })).status).toBe(
        200,
      );
      const [aposImediata] = await banco.db.select().from(sessoes).where(eq(sessoes.id, sessaoInicial.id));
      expect(aposImediata.ultimoAcessoEm.getTime()).toBe(sessaoInicial.ultimoAcessoEm.getTime());

      // Recua ultimo_acesso_em em 2 minutos (> 60s, < 2h) -> próxima requisição atualiza ultimo_acesso_em
      const doisMinAtras = new Date(Date.now() - 2 * 60_000);
      await banco.db.update(sessoes).set({ ultimoAcessoEm: doisMinAtras }).where(eq(sessoes.id, sessaoInicial.id));
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${accessToken}` } })).status).toBe(
        200,
      );
      const [aposThrottle] = await banco.db.select().from(sessoes).where(eq(sessoes.id, sessaoInicial.id));
      expect(aposThrottle.ultimoAcessoEm.getTime()).toBeGreaterThan(doisMinAtras.getTime());

      // Inatividade > 2h -> 401
      await banco.db
        .update(sessoes)
        .set({ ultimoAcessoEm: new Date(Date.now() - 3 * 60 * 60_000) })
        .where(eq(sessoes.id, sessaoInicial.id));
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${accessToken}` } })).status).toBe(
        401,
      );

      // Volta ultimo_acesso_em para agora, mas vence expira_em (expiração absoluta) -> 401
      await banco.db
        .update(sessoes)
        .set({ ultimoAcessoEm: new Date(), expiraEm: new Date(Date.now() - 1000) })
        .where(eq(sessoes.id, sessaoInicial.id));
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${accessToken}` } })).status).toBe(
        401,
      );
    } finally {
      await app.close();
    }
  });

  it('X-Forwarded-For forjado sem TRUST_PROXY não muda o balde do rate limit de 401 por IP', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      let recebeu429 = false;
      for (let i = 1; i <= 25; i++) {
        const res = await fetch(`${base}/api/auth/me`, {
          headers: {
            authorization: 'Bearer token-invalido-forjado',
            'x-forwarded-for': `198.51.100.${i}`,
          },
        });
        if (res.status === 429) {
          recebeu429 = true;
          break;
        }
        expect(res.status).toBe(401);
      }
      expect(recebeu429).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('tokens inválidos em massa não derrubam quem já está logado na mesma rede, e a sessão revogada volta a ser barrada', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'nat-a', nome: 'Rede A', estado: 'ATIVA' })
        .returning();
      const senha = 'SenhaRedeCompartilhada1!';
      await banco.db.insert(usuarios).values({
        tenantId: emp.id,
        nome: 'Operador Rede',
        email: 'op@nat.local',
        senhaHash: await hashSenha(senha),
        perfil: 'LOGISTICA',
      });
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'nat-a', email: 'op@nat.local', senha }),
      });
      const { accessToken } = (await login.json()) as { accessToken: string };
      const me = async (token: string) =>
        (await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token}` } })).status;

      for (let i = 0; i < 20; i++) expect(await me('token-invalido')).toBe(401);
      expect(await me('token-invalido')).toBe(429);
      expect(await me(accessToken)).toBe(200);

      await banco.db.update(sessoes).set({ revogadaEm: new Date() });
      expect(await me(accessToken)).toBe(401);
      expect(await me(accessToken)).toBe(429);
    } finally {
      await app.close();
    }
  });

  it('login em andamento com a senha antiga não abre sessão depois que a senha é trocada', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    const troca = await banco.pool.connect();
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'cor-a', nome: 'Corrida A', estado: 'ATIVA' })
        .returning();
      const senhaAntiga = 'SenhaAntigaVazada1!';
      const [u] = await banco.db
        .insert(usuarios)
        .values({
          tenantId: emp.id,
          nome: 'Operador Corrida',
          email: 'op@cor.local',
          senhaHash: await hashSenha(senhaAntiga),
          perfil: 'LOGISTICA',
        })
        .returning();
      const novoHash = await hashSenha('SenhaNovaSegura456!');

      // A troca já gravou o hash novo, mas ainda não commitou quando o login lê e confere o antigo
      await troca.query('BEGIN');
      await troca.query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [novoHash, u.id]);
      let respondeu = false;
      const login = fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'cor-a', email: 'op@cor.local', senha: senhaAntiga }),
      }).finally(() => (respondeu = true));
      await new Promise((r) => setTimeout(r, 2_500));
      expect(respondeu).toBe(false);
      await troca.query('COMMIT');

      expect((await login).status).toBe(401);
      expect(await banco.db.select().from(sessoes)).toHaveLength(0);
    } finally {
      await troca.query('ROLLBACK');
      troca.release();
      await app.close();
    }
  });

  it('faxina em lotes com role de manutenção apaga sessões > 30 dias, preserva recentes/ativas e mantém auditoria íntegra', async () => {
    const [emp] = await banco.db
      .insert(empresas)
      .values({ codigo: 'fax-a', nome: 'Faxina A', estado: 'ATIVA' })
      .returning();
    const [u] = await banco.db
      .insert(usuarios)
      .values({
        tenantId: emp.id,
        nome: 'Admin Faxina',
        email: 'fax@ses.local',
        senhaHash: await hashSenha('SenhaFaxina12345!'),
        perfil: 'ADMIN',
      })
      .returning();

    const diaMs = 24 * 60 * 60 * 1000;
    const agora = Date.now();

    const [antigaRevogada, antigaExpirada, recenteRevogada, ativa] = await banco.db
      .insert(sessoes)
      .values([
        {
          tenantId: emp.id,
          usuarioId: u.id,
          tokenHash: '1'.repeat(64),
          expiraEm: new Date(agora + diaMs),
          revogadaEm: new Date(agora - 35 * diaMs),
        },
        {
          tenantId: emp.id,
          usuarioId: u.id,
          tokenHash: '2'.repeat(64),
          expiraEm: new Date(agora - 40 * diaMs),
          revogadaEm: null,
        },
        {
          tenantId: emp.id,
          usuarioId: u.id,
          tokenHash: '3'.repeat(64),
          expiraEm: new Date(agora + diaMs),
          revogadaEm: new Date(agora - 5 * diaMs),
        },
        {
          tenantId: emp.id,
          usuarioId: u.id,
          tokenHash: '4'.repeat(64),
          expiraEm: new Date(agora + diaMs),
          revogadaEm: null,
        },
      ])
      .returning();

    // Registra auditoria apontando para a sessão antiga que será apagada
    await banco.db.insert(auditoria).values({
      tenantId: emp.id,
      autorUsuarioId: u.id,
      autorTipo: 'USUARIO',
      acao: 'SESSAO_CRIADA',
      alvoTipo: 'sessao',
      alvoId: antigaRevogada.id,
    });

    const resultado = await limparSessoesAntigas(poolManutencao, { diasRetencao: 30, tamanhoLote: 1 });
    expect(resultado.removidas).toBe(2);
    expect(resultado.lotes).toBe(2);

    const restantes = await banco.db.select({ id: sessoes.id }).from(sessoes);
    const idsRestantes = restantes.map((r) => r.id).sort();
    expect(idsRestantes).toEqual([recenteRevogada.id, ativa.id].sort());

    // Role de manutenção NÃO consegue apagar sessões ativas/recentes nem sem filtro (RLS impede)
    const tentativaIndevida = await poolManutencao.query(`DELETE FROM "public"."sessoes"`);
    expect(tentativaIndevida.rowCount).toBe(0);

    // Registro de auditoria permanece íntegro após a faxina
    const auds = await banco.db.select().from(auditoria).where(eq(auditoria.alvoId, antigaRevogada.id));
    expect(auds).toHaveLength(1);
    expect(auds[0].alvoId).toBe(antigaRevogada.id);
    expect(antigaExpirada.id).toBeTruthy();
  });
});
