import { Controller, Get, UnauthorizedException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TenantThrottlerGuard } from '../common/guards/tenant-throttler.guard';
import { hashSenha } from '../modules/auth/senha';
import { criarAppDeTeste } from '../test-utils/app-teste';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from './roles';
import * as schema from './schema';
import { empresas, locais, usuarios } from './schema';
import { executarComTenant, TenantDbService } from './tenant-db.service';

const SENHA_RUNTIME_TESTE = 'runtime_teste_wrapper_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_wrapper_2026';

describe('TenantDbService e isolamento HTTP sob FORCE RLS (role de runtime)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let urlRuntime: string;
  let poolUnitario: Pool;
  let tenantDb: TenantDbService;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME_TESTE, SENHA_MANUTENCAO_TESTE);
    urlRuntime = urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME_TESTE);
    // Pool com 1 única conexão física para provar que o contexto não vaza entre transações
    poolUnitario = new Pool({ connectionString: urlRuntime, max: 1 });
    tenantDb = new TenantDbService(drizzle(poolUnitario, { schema }));
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await poolUnitario?.end();
    await banco?.encerrar();
  });

  it('rejeita emTransacao sem contexto de empresa e não vaza contexto entre commit e rollback na mesma conexão', async () => {
    const [empA, empB] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'wrap-a', nome: 'Wrapper A', estado: 'ATIVA' },
        { codigo: 'wrap-b', nome: 'Wrapper B', estado: 'ATIVA' },
      ])
      .returning();

    await banco.db.insert(locais).values([
      { tenantId: empA.id, nome: 'Patio A', funcao: 'MISTO' },
      { tenantId: empB.id, nome: 'Patio B', funcao: 'MISTO' },
    ]);

    // Sem contexto -> 401
    await expect(tenantDb.emTransacao((tx) => tx.select().from(locais))).rejects.toThrow(UnauthorizedException);
    await expect(tenantDb.emTransacao((tx) => tx.select().from(locais), 'nao-e-uuid')).rejects.toThrow(
      UnauthorizedException,
    );

    // Empresa A via AsyncLocalStorage -> lê apenas Patio A
    const nomesA = await executarComTenant(empA.id, () =>
      tenantDb.emTransacao(async (tx) => (await tx.select().from(locais)).map((l) => l.nome)),
    );
    expect(nomesA).toEqual(['Patio A']);

    // Força rollback na Empresa A na mesma conexão física
    await expect(
      executarComTenant(empA.id, () =>
        tenantDb.emTransacao(async (tx) => {
          await tx.select().from(locais);
          throw new Error('falha-simulada');
        }),
      ),
    ).rejects.toThrow('falha-simulada');

    // Empresa B na mesma conexão física -> lê apenas Patio B
    const nomesB = await executarComTenant(empB.id, () =>
      tenantDb.emTransacao(async (tx) => (await tx.select().from(locais)).map((l) => l.nome)),
    );
    expect(nomesB).toEqual(['Patio B']);

    // Fora de transação com role de runtime -> 0 linhas
    const semContexto = await tenantDb.semContextoGlobal((db) => db.select().from(locais));
    expect(semContexto).toEqual([]);
  });

  it('ignora cabeçalho x-tenant-id e query tenantId forjados via HTTP e isola dados entre empresas sob role de runtime', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'http-a', nome: 'HTTP A', estado: 'ATIVA' },
          { codigo: 'http-b', nome: 'HTTP B', estado: 'ATIVA' },
        ])
        .returning();

      const senha = 'SenhaSeguraHttp123!';
      const hash = await hashSenha(senha);
      await banco.db.insert(usuarios).values([
        { tenantId: empA.id, nome: 'Admin A', email: 'admin@a.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: empB.id, nome: 'Admin B', email: 'admin@b.local', senhaHash: hash, perfil: 'ADMIN' },
      ]);

      await banco.db.insert(locais).values([
        { tenantId: empA.id, nome: 'Local Exclusivo A', funcao: 'MISTO' },
        { tenantId: empB.id, nome: 'Local Exclusivo B', funcao: 'MISTO' },
      ]);

      const loginA = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'http-a', email: 'admin@a.local', senha }),
      });
      expect(loginA.status).toBe(200);
      const { accessToken: tokenA } = (await loginA.json()) as { accessToken: string };

      // Query ?tenantId= desconhecida é rejeitada pela validação estrita (forbidNonWhitelisted)
      const resQueryForjada = await fetch(`${base}/api/locais?tenantId=${empB.id}`, {
        headers: { authorization: `Bearer ${tokenA}` },
      });
      expect(resQueryForjada.status).toBe(400);

      // Cabeçalho x-tenant-id forjado é ignorado e retorna apenas dados da empresa A (sob RLS)
      const resLocaisA = await fetch(`${base}/api/locais`, {
        headers: {
          authorization: `Bearer ${tokenA}`,
          'x-tenant-id': empB.id,
        },
      });
      expect(resLocaisA.status).toBe(200);
      const listaA = (await resLocaisA.json()) as Array<{ nome: string }>;
      expect(listaA.map((l) => l.nome)).toEqual(['Local Exclusivo A']);
    } finally {
      await app.close();
    }
  });
});

@Controller('ping-throttle')
class PingThrottleController {
  @Get()
  ping() {
    return { ok: true };
  }
}

describe('TenantThrottlerGuard (isolamento de 429 por empresa)', () => {
  it('limitar Empresa A com 429 não bloqueia Empresa B vindo do mesmo IP', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: 2 }] })],
      controllers: [PingThrottleController],
      providers: [{ provide: APP_GUARD, useClass: TenantThrottlerGuard }],
    }).compile();

    const app = moduleRef.createNestApplication();
    // Simula req.user já populado pelo JwtAuthGuard (vem antes do TenantThrottlerGuard)
    app.use(
      (
        req: { headers: Record<string, string | undefined>; user?: { tenantId: string; id: number } },
        _res: unknown,
        next: () => void,
      ) => {
        const simulado = req.headers['x-test-auth-tenant'];
        if (simulado) {
          req.user = { tenantId: simulado, id: Number(req.headers['x-test-auth-usuario'] ?? 1) };
        }
        next();
      },
    );
    await app.init();
    await app.listen(0, '127.0.0.1');
    const endereco = app.getHttpServer().address();
    const base = `http://127.0.0.1:${endereco.port}`;

    try {
      const empA = '11111111-1111-4111-8111-111111111111';
      const empB = '22222222-2222-4222-8222-222222222222';

      expect((await fetch(`${base}/ping-throttle`, { headers: { 'x-test-auth-tenant': empA } })).status).toBe(200);
      expect((await fetch(`${base}/ping-throttle`, { headers: { 'x-test-auth-tenant': empA } })).status).toBe(200);
      expect((await fetch(`${base}/ping-throttle`, { headers: { 'x-test-auth-tenant': empA } })).status).toBe(429);

      // Colega da mesma empresa tem a própria cota
      const colega = { 'x-test-auth-tenant': empA, 'x-test-auth-usuario': '2' };
      expect((await fetch(`${base}/ping-throttle`, { headers: colega })).status).toBe(200);

      // Empresa B no mesmo IP continua recebendo 200
      expect((await fetch(`${base}/ping-throttle`, { headers: { 'x-test-auth-tenant': empB } })).status).toBe(200);
      expect((await fetch(`${base}/ping-throttle`, { headers: { 'x-test-auth-tenant': empB } })).status).toBe(200);
      expect((await fetch(`${base}/ping-throttle`, { headers: { 'x-test-auth-tenant': empB } })).status).toBe(429);
    } finally {
      await app.close();
    }
  });
});
