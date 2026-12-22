import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { executarComRequestId } from '../../common/logging/request-context';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import * as schema from '../../db/schema';
import { EMPRESA_DEMO_ID, empresas, locais, usuarios } from '../../db/schema';
import { executarComTenant, TenantDbService } from '../../db/tenant-db.service';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { criarCenario } from '../../test-utils/cenario';
import { hashSenha } from '../auth/senha';
import { gerarTokenSessao } from '../auth/sessao-token';
import { AuditoriaService } from './auditoria.service';

const SENHA_RUNTIME_TESTE = 'runtime_teste_auditoria_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_auditoria_2026';

describe('Auditoria append-only, request_id e proteção contra cache entre empresas (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let urlRuntime: string;
  let poolRuntime: Pool;
  let auditoriaService: AuditoriaService;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME_TESTE, SENHA_MANUTENCAO_TESTE);
    urlRuntime = urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME_TESTE);
    poolRuntime = new Pool({ connectionString: urlRuntime, max: 2 });
    auditoriaService = new AuditoriaService(new TenantDbService(drizzle(poolRuntime, { schema })));
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await poolRuntime?.end();
    await banco?.encerrar();
  });

  it('permite SELECT/INSERT via wrapper sob RLS, sanitiza dados sensíveis e bloqueia UPDATE/DELETE para role de runtime', async () => {
    const [empA, empB] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'aud-a', nome: 'Auditoria A', estado: 'ATIVA' },
        { codigo: 'aud-b', nome: 'Auditoria B', estado: 'ATIVA' },
      ])
      .returning();

    const hash = await hashSenha('SenhaSeguraAud123!');
    const [uA, uB] = await banco.db
      .insert(usuarios)
      .values([
        { tenantId: empA.id, nome: 'Admin A', email: 'a@aud.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: empB.id, nome: 'Admin B', email: 'b@aud.local', senhaHash: hash, perfil: 'ADMIN' },
      ])
      .returning();

    const regA = await executarComRequestId('req-auditoria-001', () =>
      executarComTenant(empA.id, () =>
        auditoriaService.registrar({
          autorUsuarioId: uA.id,
          autorTipo: 'USUARIO',
          acao: 'CONFIG_ALTERADA',
          alvoTipo: 'empresa',
          alvoId: empA.id,
          estadoAnterior: { tolerancia: 4, senhaTemporaria: 'NAO-GRAVAR-123' },
          estadoNovo: { tolerancia: 6, email: 'secreto@aud.local' },
          motivo: 'Ajuste operacional',
        }),
      ),
    );

    expect(regA.requestId).toBe('req-auditoria-001');
    expect(regA.estadoAnterior).toEqual({ tolerancia: 4, senhaTemporaria: '[REDIGIDO]' });
    expect(regA.estadoNovo).toEqual({ tolerancia: 6, email: '[REDIGIDO]' });

    await executarComTenant(empB.id, () =>
      auditoriaService.registrar({
        autorUsuarioId: uB.id,
        autorTipo: 'USUARIO',
        acao: 'OUTRA_ACAO',
        alvoTipo: 'empresa',
        alvoId: empB.id,
      }),
    );

    // Empresa A só enxerga sua própria auditoria
    const listaA = await executarComTenant(empA.id, () => auditoriaService.listar());
    expect(listaA).toMatchObject({ total: 1, itens: [{ acao: 'CONFIG_ALTERADA', autor: { nome: 'Admin A' } }] });

    // Role de runtime NÃO pode executar UPDATE nem DELETE na tabela auditoria (42501 permission denied)
    const client = await poolRuntime.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [empA.id]);
      await expect(
        client.query(`UPDATE "public"."auditoria" SET motivo = 'Adulterado' WHERE id = $1`, [regA.id]),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('ROLLBACK');

      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [empA.id]);
      await expect(client.query(`DELETE FROM "public"."auditoria" WHERE id = $1`, [regA.id])).rejects.toMatchObject({
        code: '42501',
      });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('GET /auditoria: só ADMIN e AUDITOR, com filtros, paginação, motorista mascarado e as ações do pátio', async () => {
    const token = gerarTokenSessao(EMPRESA_DEMO_ID);
    const c = await criarCenario(banco.db, token);
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const chamar = async (metodo: string, caminho: string, corpo?: unknown) => {
        const r = await fetch(`${base}/api${caminho}`, {
          method: metodo,
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: corpo === undefined ? undefined : JSON.stringify(corpo),
        });
        return { status: r.status, corpo: await r.json() };
      };
      const cacambaId = c.cacambas.cheia.id;
      const prog = await chamar('POST', '/programacoes', {
        cacambaId,
        compradoraId: c.compradoras.A.id,
        dataPrevista: '2099-12-30',
      });
      expect((await chamar('PATCH', `/programacoes/${prog.corpo.id}/cancelar`)).status).toBe(200);
      const venda = await chamar('POST', '/movimentacoes/venda-coleta', {
        cacambaId,
        materialId: c.materiais.material1.id,
        pesoBrutoKg: 12410,
        motorista: 'Carlos Pereira',
      });
      const idVenda = venda.corpo.movimentacao.id;
      expect((await chamar('PATCH', `/movimentacoes/${idVenda}/nf-venda`, { numeroNf: '777' })).status).toBe(200);

      const trilha = await chamar('GET', '/auditoria?limite=2');
      expect(trilha.corpo.total).toBe(3);
      expect(trilha.corpo.itens).toMatchObject([
        { acao: 'NF_VENDA_PREENCHIDA', alvoId: idVenda, estadoNovo: { numeroNf: '777' }, autor: { id: c.usuario.id } },
        { acao: 'PROGRAMACAO_CANCELADA', estadoNovo: { status: 'CANCELADA' } },
      ]);
      const resto = await chamar('GET', '/auditoria?limite=2&deslocamento=2');
      expect(resto.corpo.itens.map((i: { acao: string }) => i.acao)).toEqual(['PROGRAMACAO_CRIADA']);
      expect((await chamar('GET', '/auditoria?acao=PROGRAMACAO_CRIADA&de=2020-01-01&ate=2020-01-02')).corpo.total).toBe(
        0,
      );
      expect((await chamar('GET', '/auditoria?limite=9999')).status).toBe(400);

      await executarComTenant(c.empresa.id, () =>
        auditoriaService.registrar({
          autorTipo: 'SISTEMA',
          acao: 'TESTE_MOTIVO',
          alvoTipo: 'teste',
          alvoId: '1',
          motivo: 'Pedido de Carlos Pereira',
        }),
      );
      await banco.db.update(usuarios).set({ perfil: 'AUDITOR' }).where(eq(usuarios.id, c.usuario.id));
      const doAuditor = await chamar('GET', '/auditoria?acao=TESTE_MOTIVO');
      expect(doAuditor.corpo.itens[0].motivo).toBe('Texto oculto para este perfil');
      await banco.db.update(usuarios).set({ perfil: 'CONTROLE' }).where(eq(usuarios.id, c.usuario.id));
      expect((await chamar('GET', '/auditoria')).status).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('retorna X-Request-Id em respostas e erros, e impede cache compartilhado entre Empresa A e Empresa B', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'cache-a', nome: 'Cache A', estado: 'ATIVA' },
          { codigo: 'cache-b', nome: 'Cache B', estado: 'ATIVA' },
        ])
        .returning();

      const senha = 'SenhaCacheTeste123!';
      const hash = await hashSenha(senha);
      await banco.db.insert(usuarios).values([
        { tenantId: empA.id, nome: 'Admin A', email: 'a@cache.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: empB.id, nome: 'Admin B', email: 'b@cache.local', senhaHash: hash, perfil: 'ADMIN' },
      ]);
      await banco.db.insert(locais).values([
        { tenantId: empA.id, nome: 'Patio Privado A', funcao: 'MISTO' },
        { tenantId: empB.id, nome: 'Patio Privado B', funcao: 'MISTO' },
      ]);

      const loginA = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'cache-a', email: 'a@cache.local', senha }),
      });
      const loginB = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'cache-b', email: 'b@cache.local', senha }),
      });
      const { accessToken: tokenA } = (await loginA.json()) as { accessToken: string };
      const { accessToken: tokenB } = (await loginB.json()) as { accessToken: string };

      const resA = await fetch(`${base}/api/locais`, {
        headers: { authorization: `Bearer ${tokenA}`, 'x-request-id': 'req-cache-empresa-a' },
      });
      expect(resA.status).toBe(200);
      expect(resA.headers.get('x-request-id')).toBe('req-cache-empresa-a');
      expect(resA.headers.get('cache-control')).toBe('private, no-store');
      expect(resA.headers.get('vary')?.toLowerCase()).toContain('authorization');
      expect(resA.headers.get('vary')?.toLowerCase()).toContain('cookie');
      const dadosA = (await resA.json()) as Array<{ nome: string }>;
      expect(dadosA.map((l) => l.nome)).toEqual(['Patio Privado A']);

      const resB = await fetch(`${base}/api/locais`, {
        headers: { authorization: `Bearer ${tokenB}` },
      });
      expect(resB.status).toBe(200);
      expect(resB.headers.get('x-request-id')).toBeTruthy();
      expect(resB.headers.get('cache-control')).toBe('private, no-store');
      const dadosB = (await resB.json()) as Array<{ nome: string }>;
      expect(dadosB.map((l) => l.nome)).toEqual(['Patio Privado B']);

      // Erro inclui requestId no JSON para suporte
      const resErro = await fetch(`${base}/api/locais`, {
        headers: { 'x-request-id': 'req-erro-suporte-01' },
      });
      expect(resErro.status).toBe(401);
      expect(resErro.headers.get('x-request-id')).toBe('req-erro-suporte-01');
      const corpoErro = (await resErro.json()) as { requestId?: string };
      expect(corpoErro.requestId).toBe('req-erro-suporte-01');
    } finally {
      await app.close();
    }
  });
});
