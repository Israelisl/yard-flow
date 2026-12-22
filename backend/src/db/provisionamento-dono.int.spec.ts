import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarAppDeTeste } from '../test-utils/app-teste';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import {
  criarEmpresaEAdminInicial,
  reativarEmpresaDono,
  redefinirAdminDono,
  suspenderEmpresaDono,
} from './provisionamento-dono';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from './roles';
import { auditoria, empresas, filaEspelhoPlanilha, integracoesEspelho, usuarios } from './schema';

const SENHA_RUNTIME_TESTE = 'runtime_teste_prov_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_prov_2026';

describe('Scripts auditados do dono: provisionamento, suspensão, reativação e reset de admin (integração)', () => {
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

  it('cria empresa e admin inicial com senha temporária de 72h sem gravá-la em auditoria, suspende parando sessões/espelho, reativa e redefine admin', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const criado = await criarEmpresaEAdminInicial(banco.db, {
        codigo: 'cliente-alfa',
        nome: 'Cliente Alfa',
        limiteUsuarios: 10,
        adminNome: 'Admin Alfa',
        adminEmail: 'admin@alfa.local',
      });
      expect(criado.empresa.estado).toBe('ATIVA');
      expect(criado.senhaTemporaria.length).toBeGreaterThanOrEqual(12);

      // Senha temporária NUNCA aparece na tabela de usuários em claro nem na tabela auditoria
      const [userDb] = await banco.db.select().from(usuarios).where(eq(usuarios.id, criado.admin.id));
      expect(userDb.senhaHash).not.toContain(criado.senhaTemporaria);
      expect(userDb.mfaObrigatorio).toBe(true);
      expect(userDb.trocaSenhaObrigatoria).toBe(true);

      const audCriacao = await banco.db.select().from(auditoria);
      expect(JSON.stringify(audCriacao)).not.toContain(criado.senhaTemporaria);

      // Admin entra com senha temporária e abre sessão
      const login1 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          codigoEmpresa: 'cliente-alfa',
          email: 'admin@alfa.local',
          senha: criado.senhaTemporaria,
        }),
      });
      expect(login1.status).toBe(200);
      const { accessToken: token1 } = (await login1.json()) as { accessToken: string };
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token1}` } })).status).toBe(200);

      // Cria integração ativa e item pendente na fila do espelho
      await banco.db.insert(integracoesEspelho).values({
        tenantId: criado.empresa.id,
        ativo: true,
        credenciaisCifradas: 'x',
        ivBase64: 'y',
        authTagBase64: 'z',
        keyVersion: 1,
      });
      await banco.db.insert(filaEspelhoPlanilha).values({
        tenantId: criado.empresa.id,
        evento: 'MOVIMENTACAO_REGISTRADA',
        payload: { numero: 'R001' },
      });

      // Suspender exige confirmação explícita
      await expect(
        suspenderEmpresaDono(banco.db, {
          codigoEmpresa: 'cliente-alfa',
          motivo: 'Inadimplência contratual',
          confirmacao: 'errada',
        }),
      ).rejects.toThrow(/Confirmação explícita/);

      const susp = await suspenderEmpresaDono(banco.db, {
        codigoEmpresa: 'cliente-alfa',
        motivo: 'Solicitação formal da contratante',
        confirmacao: 'SUSPENDER:cliente-alfa',
      });
      expect(susp.estado).toBe('SUSPENSA');
      expect(susp.sessoesRevogadas).toBe(1);
      expect(susp.itensEspelhoPausados).toBe(1);

      // Sessão aberta foi derrubada (401) e novo login está bloqueado (401)
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token1}` } })).status).toBe(401);
      expect(
        (
          await fetch(`${base}/api/auth/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              codigoEmpresa: 'cliente-alfa',
              email: 'admin@alfa.local',
              senha: criado.senhaTemporaria,
            }),
          })
        ).status,
      ).toBe(401);

      // Fila pausada e integração desativada
      const [filaDb] = await banco.db
        .select()
        .from(filaEspelhoPlanilha)
        .where(eq(filaEspelhoPlanilha.tenantId, criado.empresa.id));
      expect(filaDb.status).toBe('PAUSADO_SUSPENSAO');
      const [intDb] = await banco.db
        .select()
        .from(integracoesEspelho)
        .where(eq(integracoesEspelho.tenantId, criado.empresa.id));
      expect(intDb.ativo).toBe(false);

      // Reativar empresa restaura acesso
      const reat = await reativarEmpresaDono(banco.db, {
        codigoEmpresa: 'cliente-alfa',
        motivo: 'Regularização confirmada',
      });
      expect(reat.estado).toBe('ATIVA');

      const login2 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          codigoEmpresa: 'cliente-alfa',
          email: 'admin@alfa.local',
          senha: criado.senhaTemporaria,
        }),
      });
      expect(login2.status).toBe(200);
      const { accessToken: token2 } = (await login2.json()) as { accessToken: string };

      // Redefinir admin exige confirmação explícita, revoga sessões, reseta MFA e não grava senha temporária na auditoria
      await expect(
        redefinirAdminDono(banco.db, {
          codigoEmpresa: 'cliente-alfa',
          emailAdmin: 'admin@alfa.local',
          motivo: 'Perda do autenticador confirmada por identidade',
          resetarMfa: true,
          confirmacao: 'errada',
        }),
      ).rejects.toThrow(/Confirmação explícita/);

      const reset = await redefinirAdminDono(banco.db, {
        codigoEmpresa: 'cliente-alfa',
        emailAdmin: 'admin@alfa.local',
        motivo: 'Perda do autenticador confirmada por identidade',
        resetarMfa: true,
        confirmacao: 'REDEFINIR_ADMIN:cliente-alfa:admin@alfa.local',
      });
      expect(reset.sessoesRevogadas).toBe(1);
      expect(reset.mfaResetado).toBe(true);

      // Sessão anterior (token2) foi revogada e nova senha temporária nunca aparece em auditoria
      expect((await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token2}` } })).status).toBe(401);
      const todaAuditoria = await banco.db.select().from(auditoria);
      expect(JSON.stringify(todaAuditoria)).not.toContain(reset.senhaTemporaria);
      expect(todaAuditoria.map((a) => a.acao)).toEqual(
        expect.arrayContaining([
          'EMPRESA_CRIADA',
          'ADMIN_INICIAL_CRIADO',
          'EMPRESA_SUSPENSA',
          'EMPRESA_REATIVADA',
          'ADMIN_REDEFINIDO_DONO',
        ]),
      );

      // Redefinir admin sem resetar MFA preserva o fluxo de reset de senha apenas
      const resetSemMfa = await redefinirAdminDono(banco.db, {
        codigoEmpresa: 'cliente-alfa',
        emailAdmin: 'admin@alfa.local',
        motivo: 'Troca preventiva de senha administrativa',
        resetarMfa: false,
        confirmacao: 'REDEFINIR_ADMIN:cliente-alfa:admin@alfa.local',
      });
      expect(resetSemMfa.mfaResetado).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('valida entradas, aplica limite padrão e recusa empresa ou admin inexistentes', async () => {
    await expect(
      criarEmpresaEAdminInicial(banco.db, {
        codigo: 'X',
        nome: 'Empresa Teste',
        adminNome: 'Admin Teste',
        adminEmail: 'admin@teste.local',
      }),
    ).rejects.toThrow(/Código da empresa inválido/);

    await expect(
      criarEmpresaEAdminInicial(banco.db, {
        codigo: 'empresa-val',
        nome: 'A',
        adminNome: 'Admin Teste',
        adminEmail: 'admin@teste.local',
      }),
    ).rejects.toThrow(/Nome da empresa/);

    await expect(
      criarEmpresaEAdminInicial(banco.db, {
        codigo: 'empresa-val',
        nome: 'Empresa Valida',
        adminNome: 'A',
        adminEmail: 'admin@teste.local',
      }),
    ).rejects.toThrow(/Nome do administrador/);

    await expect(
      criarEmpresaEAdminInicial(banco.db, {
        codigo: 'empresa-val',
        nome: 'Empresa Valida',
        adminNome: 'Admin Teste',
        adminEmail: 'email-invalido',
      }),
    ).rejects.toThrow(/E-mail do administrador/);

    const criada = await criarEmpresaEAdminInicial(banco.db, {
      codigo: 'empresa-padrao',
      nome: 'Empresa Padrão',
      adminNome: 'Admin Padrão',
      adminEmail: 'admin@padrao.local',
    });
    expect(criada.empresa.limiteUsuarios).toBe(25);

    await expect(
      suspenderEmpresaDono(banco.db, {
        codigoEmpresa: 'empresa-padrao',
        motivo: 'abc',
        confirmacao: 'SUSPENDER:empresa-padrao',
      }),
    ).rejects.toThrow(/motivo/);

    await expect(
      suspenderEmpresaDono(banco.db, {
        codigoEmpresa: 'inexistente-01',
        motivo: 'Motivo valido para auditoria',
        confirmacao: 'SUSPENDER:inexistente-01',
      }),
    ).rejects.toThrow(/não encontrada/);

    await expect(
      reativarEmpresaDono(banco.db, {
        codigoEmpresa: 'inexistente-01',
        motivo: 'Motivo valido para auditoria',
      }),
    ).rejects.toThrow(/não encontrada/);

    await expect(
      redefinirAdminDono(banco.db, {
        codigoEmpresa: 'inexistente-01',
        emailAdmin: 'admin@padrao.local',
        motivo: 'Motivo valido para auditoria',
        resetarMfa: false,
        confirmacao: 'REDEFINIR_ADMIN:inexistente-01:admin@padrao.local',
      }),
    ).rejects.toThrow(/não encontrada/);

    await expect(
      redefinirAdminDono(banco.db, {
        codigoEmpresa: 'empresa-padrao',
        emailAdmin: 'outro@padrao.local',
        motivo: 'Motivo valido para auditoria',
        resetarMfa: false,
        confirmacao: 'REDEFINIR_ADMIN:empresa-padrao:outro@padrao.local',
      }),
    ).rejects.toThrow(/Administrador/);

    // só ATIVA ⇄ SUSPENSA: empresa encerrada não volta ao ar nem é "suspensa"
    const motivo = 'Motivo valido para auditoria';
    const suspender = () =>
      suspenderEmpresaDono(banco.db, {
        codigoEmpresa: 'empresa-padrao',
        motivo,
        confirmacao: 'SUSPENDER:empresa-padrao',
      });
    const reativar = () => reativarEmpresaDono(banco.db, { codigoEmpresa: 'empresa-padrao', motivo });
    await expect(reativar()).rejects.toThrow(/está ATIVA/);
    await banco.db.update(empresas).set({ estado: 'ENCERRADA' }).where(eq(empresas.codigo, 'empresa-padrao'));
    await expect(reativar()).rejects.toThrow(/está ENCERRADA/);
    await expect(suspender()).rejects.toThrow(/está ENCERRADA/);
  });
});
