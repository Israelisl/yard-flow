import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import { auditoria, empresas, usuarios } from '../../db/schema';
import { listarRegistrosSuporteDono, reclassificarPrioridadeDono } from '../../db/suporte-dono';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { hashSenha } from '../auth/senha';

const SENHA_RUNTIME_TESTE = 'runtime_teste_sup_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_sup_2026';

describe('Suporte e feedback por empresa, autorização, Unicode e script do dono (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let urlRuntime: string;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME_TESTE, SENHA_MANUTENCAO_TESTE);
    urlRuntime = urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME_TESTE);
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await banco?.encerrar();
  });

  async function login(base: string, codigoEmpresa: string, email: string, senha: string): Promise<string> {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa, email, senha }),
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { accessToken: string }).accessToken;
  }

  it('restringe chamados ao ADMIN, isola empresas, remove Unicode invisível e permite leitura/reclassificação auditada pelo dono', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'sup-a', nome: 'Suporte A', estado: 'ATIVA' },
          { codigo: 'sup-b', nome: 'Suporte B', estado: 'ATIVA' },
        ])
        .returning();

      const senha = 'SenhaSuporte12345!';
      const hash = await hashSenha(senha);
      await banco.db.insert(usuarios).values([
        { tenantId: empA.id, nome: 'Admin A', email: 'admin@sa.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: empA.id, nome: 'Log A', email: 'log@sa.local', senhaHash: hash, perfil: 'LOGISTICA' },
        { tenantId: empB.id, nome: 'Admin B', email: 'admin@sb.local', senhaHash: hash, perfil: 'ADMIN' },
      ]);

      const tokenAdminA = await login(base, 'sup-a', 'admin@sa.local', senha);
      const tokenLogA = await login(base, 'sup-a', 'log@sa.local', senha);
      const tokenAdminB = await login(base, 'sup-b', 'admin@sb.local', senha);

      // Perfil não-admin NÃO pode abrir nem listar chamados (403 no servidor)
      expect(
        (
          await fetch(`${base}/api/suporte/chamados`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenLogA}` },
            body: JSON.stringify({ assunto: 'Tentativa', mensagem: 'Não deveria abrir' }),
          })
        ).status,
      ).toBe(403);
      expect(
        (await fetch(`${base}/api/suporte/chamados`, { headers: { authorization: `Bearer ${tokenLogA}` } })).status,
      ).toBe(403);

      // Perfil não-admin PODE enviar feedback (Unicode invisível removido)
      const resFb = await fetch(`${base}/api/suporte/feedback`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenLogA}` },
        body: JSON.stringify({ assunto: 'Filtro\u200B novo', mensagem: 'Adicionar filtro\u202E rápido no painel' }),
      });
      expect(resFb.status).toBe(201);

      // Texto acima de 2000 caracteres é recusado com 400
      const resGrande = await fetch(`${base}/api/suporte/chamados`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ assunto: 'Grande', mensagem: 'x'.repeat(2001) }),
      });
      expect(resGrande.status).toBe(400);

      // Admin A abre chamado urgente; Admin B abre chamado baixo -> cada um vê apenas os seus
      const resChamA = await fetch(`${base}/api/suporte/chamados`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ assunto: 'Chamado A', mensagem: 'Falha na tela de exportação', prioridade: 'URGENTE' }),
      });
      expect(resChamA.status).toBe(201);
      const chamadoA = (await resChamA.json()) as { id: string; prioridade: string };
      expect(chamadoA.prioridade).toBe('URGENTE');

      expect(
        (
          await fetch(`${base}/api/suporte/chamados`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminB}` },
            body: JSON.stringify({ assunto: 'Chamado B', mensagem: 'Dúvida na empresa B', prioridade: 'BAIXA' }),
          })
        ).status,
      ).toBe(201);

      // Repetir o envio com a mesma chave devolve o mesmo chamado; outro texto com ela é recusado
      const comChave = async (mensagem: string) => {
        const r = await fetch(`${base}/api/suporte/chamados`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${tokenAdminB}`,
            'idempotency-key': 'chamado-b-01',
          },
          body: JSON.stringify({ assunto: 'Repetido', mensagem }),
        });
        return { status: r.status, id: ((await r.json()) as { id?: string }).id };
      };
      const [envio1, envio2] = await Promise.all([comChave('Mesmo texto'), comChave('Mesmo texto')]);
      expect(envio1.status).toBe(201);
      expect(envio2).toEqual(envio1);
      expect((await comChave('Outro texto')).status).toBe(409);

      // Admin A abre chamado sem prioridade (usa padrão NORMAL) e lista os 2 chamados da empresa A
      const resChamDefault = await fetch(`${base}/api/suporte/chamados`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ assunto: 'Chamado Padrão', mensagem: 'Dúvida com prioridade padrão' }),
      });
      expect(resChamDefault.status).toBe(201);
      expect(((await resChamDefault.json()) as { prioridade: string }).prioridade).toBe('NORMAL');

      const listaA = (await (
        await fetch(`${base}/api/suporte/chamados`, { headers: { authorization: `Bearer ${tokenAdminA}` } })
      ).json()) as Array<{ assunto: string }>;
      expect(listaA.map((c) => c.assunto).sort()).toEqual(['Chamado A', 'Chamado Padrão']);

      // Script do dono lê registros (todos e filtrado por tipo) e rejeita ID inexistente na reclassificação
      const todosDono = await listarRegistrosSuporteDono(banco.db);
      expect(todosDono).toHaveLength(5);
      const soSuporte = await listarRegistrosSuporteDono(banco.db, 'SUPORTE');
      expect(soSuporte).toHaveLength(4);
      await expect(
        reclassificarPrioridadeDono(banco.db, {
          id: '00000000-0000-4000-8000-999999999999',
          prioridade: 'BAIXA',
          motivo: 'Inexistente',
        }),
      ).rejects.toThrow(/não encontrado/);
      const fbDono = todosDono.find((r) => r.tipo === 'FEEDBACK');
      expect(fbDono?.assunto).toBe('Filtro novo');
      expect(fbDono?.mensagem).not.toMatch(/[\u200B\u202E]/);

      const reclassificado = await reclassificarPrioridadeDono(banco.db, {
        id: chamadoA.id,
        prioridade: 'NORMAL',
        motivo: 'Impacto localizado, sem parada de operação',
      });
      expect(reclassificado.prioridade).toBe('NORMAL');

      const auds = await banco.db
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, 'SUPORTE_PRIORIDADE_RECLASSIFICADA'));
      expect(auds).toHaveLength(1);
      expect(auds[0].autorTipo).toBe('DONO');
      expect(auds[0].estadoAnterior).toEqual({ prioridade: 'URGENTE' });
      expect(auds[0].estadoNovo).toEqual({ prioridade: 'NORMAL' });
    } finally {
      await app.close();
    }
  });
});
