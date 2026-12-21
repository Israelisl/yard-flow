import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import { auditoria, empresas, usuarios } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { MSG_LOGIN_INVALIDO } from './auth.service';
import { gerarCodigoTotp, gerarCodigoTotpParaPasso, passoTotpParaTimestamp } from './mfa-totp';
import { hashSenha } from './senha';

const SENHA_RUNTIME_TESTE = 'runtime_teste_mfa_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_mfa_2026';

describe('Onboarding por senha temporária (72h), teto de usuários, MFA TOTP e reautenticação (integração)', () => {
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

  it('cria usuário com senha temporária de 72h, bloqueia criação de ADMIN, respeita teto e força troca no primeiro acesso', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'onb-a', nome: 'Onboarding A', estado: 'ATIVA', limiteUsuarios: 2 })
        .returning();

      const senhaAdmin = 'SenhaAdminForte123!';
      await banco.db.insert(usuarios).values({
        tenantId: emp.id,
        nome: 'Admin Onb',
        email: 'admin@onb.local',
        senhaHash: await hashSenha(senhaAdmin),
        perfil: 'ADMIN',
      });

      const loginAdmin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'onb-a', email: 'admin@onb.local', senha: senhaAdmin }),
      });
      const { accessToken: tokenAdmin } = (await loginAdmin.json()) as { accessToken: string };

      // Admin da empresa NÃO pode criar outro ADMIN (D14)
      const resCriarAdmin = await fetch(`${base}/api/usuarios`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ nome: 'Outro Admin', email: 'admin2@onb.local', perfil: 'ADMIN' }),
      });
      expect(resCriarAdmin.status).toBe(400);

      // Cria usuário LOGISTICA (2º usuário -> atinge teto de 2)
      const resCriar = await fetch(`${base}/api/usuarios`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ nome: 'Operador Log', email: 'log@onb.local', perfil: 'LOGISTICA' }),
      });
      expect(resCriar.status).toBe(201);
      const { usuario: criado, senhaTemporaria } = (await resCriar.json()) as {
        usuario: { id: number; trocaSenhaObrigatoria: boolean };
        senhaTemporaria: string;
      };
      expect(criado.trocaSenhaObrigatoria).toBe(true);
      expect(senhaTemporaria.length).toBeGreaterThanOrEqual(12);

      // Senha temporária NUNCA aparece em claro no banco nem na tabela de auditoria
      const [userDb] = await banco.db.select().from(usuarios).where(eq(usuarios.id, criado.id));
      expect(userDb.senhaHash).not.toContain(senhaTemporaria);
      const logsAud = await banco.db.select().from(auditoria);
      expect(JSON.stringify(logsAud)).not.toContain(senhaTemporaria);

      // 3º usuário esbarra no teto configurável de usuários da empresa (limiteUsuarios = 2)
      const resAcimaTeto = await fetch(`${base}/api/usuarios`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ nome: 'Extra', email: 'extra@onb.local', perfil: 'AUDITOR' }),
      });
      expect(resAcimaTeto.status).toBe(422);
      expect(((await resAcimaTeto.json()) as { codigo: string }).codigo).toBe('LIMITE_USUARIOS_ATINGIDO');

      // Primeiro login com senha temporária bloqueia rotas comuns até trocar senha
      const loginTemp = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'onb-a', email: 'log@onb.local', senha: senhaTemporaria }),
      });
      expect(loginTemp.status).toBe(200);
      const { accessToken: tokenTemp } = (await loginTemp.json()) as { accessToken: string };

      const resBloqueada = await fetch(`${base}/api/locais`, {
        headers: { authorization: `Bearer ${tokenTemp}` },
      });
      expect(resBloqueada.status).toBe(403);
      expect(((await resBloqueada.json()) as { codigo: string }).codigo).toBe('TROCA_SENHA_OBRIGATORIA');

      // Troca obrigatória de senha libera o acesso e invalida a senha temporária
      const novaSenha = 'SenhaDefinitivaSegura789!';
      const resTroca = await fetch(`${base}/api/auth/trocar-senha`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenTemp}` },
        body: JSON.stringify({ senhaAtual: senhaTemporaria, novaSenha }),
      });
      expect(resTroca.status).toBe(200);
      const { accessToken: tokenDefinitivo } = (await resTroca.json()) as { accessToken: string };

      expect(
        (await fetch(`${base}/api/locais`, { headers: { authorization: `Bearer ${tokenDefinitivo}` } })).status,
      ).toBe(200);

      // Senha temporária já usada devolve o mesmo 401 genérico
      const resReusoTemp = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'onb-a', email: 'log@onb.local', senha: senhaTemporaria }),
      });
      expect(resReusoTemp.status).toBe(401);
      expect(((await resReusoTemp.json()) as { message: string }).message).toBe(MSG_LOGIN_INVALIDO);

      // Reset pelo admin exige reautenticação recente
      const resResetSemReauth = await fetch(`${base}/api/usuarios/${criado.id}/reset-senha`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resResetSemReauth.status).toBe(403);
      expect(((await resResetSemReauth.json()) as { codigo: string }).codigo).toBe('REAUTENTICACAO_OBRIGATORIA');

      // Após reautenticação, reset gera nova senha temporária de 72h e revoga sessão aberta do usuário
      expect(
        (
          await fetch(`${base}/api/auth/reautenticar`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
            body: JSON.stringify({ senha: senhaAdmin }),
          })
        ).status,
      ).toBe(200);

      const resReset = await fetch(`${base}/api/usuarios/${criado.id}/reset-senha`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resReset.status).toBe(200);
      const { senhaTemporaria: novaTemp } = (await resReset.json()) as { senhaTemporaria: string };

      // Sessão antiga do usuário foi revogada imediatamente
      expect(
        (await fetch(`${base}/api/locais`, { headers: { authorization: `Bearer ${tokenDefinitivo}` } })).status,
      ).toBe(401);

      // Se a senha temporária expirar (>72h), login devolve o mesmo erro genérico 401
      await banco.db
        .update(usuarios)
        .set({ senhaTemporariaExpiraEm: new Date(Date.now() - 1000) })
        .where(eq(usuarios.id, criado.id));

      const resExpirada = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'onb-a', email: 'log@onb.local', senha: novaTemp }),
      });
      expect(resExpirada.status).toBe(401);
      expect(((await resExpirada.json()) as { message: string }).message).toBe(MSG_LOGIN_INVALIDO);
    } finally {
      await app.close();
    }
  });

  it('exige MFA para admin, bloqueia rotas sem 2º fator, impede replay/força bruta e consome código de recuperação uma única vez', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'mfa-a', nome: 'MFA A', estado: 'ATIVA' })
        .returning();

      const senhaAdmin = 'SenhaAdminMfa1234!';
      await banco.db.insert(usuarios).values({
        tenantId: emp.id,
        nome: 'Admin MFA',
        email: 'admin@mfa.local',
        senhaHash: await hashSenha(senhaAdmin),
        perfil: 'ADMIN',
        mfaObrigatorio: true,
      });

      const login1 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'mfa-a', email: 'admin@mfa.local', senha: senhaAdmin }),
      });
      expect(login1.status).toBe(200);
      const { accessToken: token1 } = (await login1.json()) as { accessToken: string };

      // Sem segundo fator, nenhuma rota de admin responde
      const resSemMfa = await fetch(`${base}/api/usuarios`, {
        headers: { authorization: `Bearer ${token1}` },
      });
      expect(resSemMfa.status).toBe(403);
      expect(((await resSemMfa.json()) as { codigo: string }).codigo).toBe('MFA_OBRIGATORIO');

      // Inicia e confirma MFA TOTP
      const resIniciar = await fetch(`${base}/api/auth/mfa/iniciar`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token1}` },
      });
      expect(resIniciar.status).toBe(200);
      const { segredo } = (await resIniciar.json()) as { segredo: string };

      const passoInicial = passoTotpParaTimestamp(Date.now()) - 1;
      const codigoInicial = gerarCodigoTotpParaPasso(segredo, passoInicial);
      const resConfirmar = await fetch(`${base}/api/auth/mfa/confirmar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token1}` },
        body: JSON.stringify({ codigo: codigoInicial }),
      });
      expect(resConfirmar.status).toBe(200);
      const { codigosRecuperacao } = (await resConfirmar.json()) as { codigosRecuperacao: string[] };
      expect(codigosRecuperacao).toHaveLength(8);

      // Agora a rota de admin responde 200
      expect((await fetch(`${base}/api/usuarios`, { headers: { authorization: `Bearer ${token1}` } })).status).toBe(
        200,
      );

      // Novo login exige verificação de MFA novamente
      const login2 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'mfa-a', email: 'admin@mfa.local', senha: senhaAdmin }),
      });
      const { accessToken: token2 } = (await login2.json()) as { accessToken: string };

      // Reuso do mesmo código TOTP na mesma janela falha (anti-replay)
      const resReplay = await fetch(`${base}/api/auth/mfa/verificar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token2}` },
        body: JSON.stringify({ codigo: codigoInicial }),
      });
      expect(resReplay.status).toBe(401);

      // Código de recuperação funciona UMA única vez
      const codigoRec = codigosRecuperacao[0];
      const resRec1 = await fetch(`${base}/api/auth/mfa/recuperar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token2}` },
        body: JSON.stringify({ codigoRecuperacao: codigoRec }),
      });
      expect(resRec1.status).toBe(200);

      // Terceiro login: reuso do mesmo código de recuperação falha, e 5 erros de TOTP bloqueiam com 429
      const login3 = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: 'mfa-a', email: 'admin@mfa.local', senha: senhaAdmin }),
      });
      const { accessToken: token3 } = (await login3.json()) as { accessToken: string };

      const resRec2 = await fetch(`${base}/api/auth/mfa/recuperar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token3}` },
        body: JSON.stringify({ codigoRecuperacao: codigoRec }),
      });
      expect(resRec2.status).toBe(401);

      let bloqueou429 = false;
      for (let i = 0; i < 5; i++) {
        const resErro = await fetch(`${base}/api/auth/mfa/verificar`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token3}` },
          body: JSON.stringify({ codigo: '000000' }),
        });
        if (resErro.status === 429) {
          bloqueou429 = true;
          break;
        }
      }
      expect(bloqueou429).toBe(true);

      // Reconfigurar MFA exige reautenticação recente (token1 já passou, mas vamos testar com token2 sem reauth)
      const resReconfigSemReauth = await fetch(`${base}/api/auth/mfa/reconfigurar`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token2}` },
      });
      expect(resReconfigSemReauth.status).toBe(403);
      expect(((await resReconfigSemReauth.json()) as { codigo: string }).codigo).toBe('REAUTENTICACAO_OBRIGATORIA');

      // Verifica que gerarCodigoTotp gera 6 dígitos
      expect(gerarCodigoTotp(segredo)).toMatch(/^\d{6}$/);
    } finally {
      await app.close();
    }
  });
});
