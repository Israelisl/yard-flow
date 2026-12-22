import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { redefinirAdminDono } from '../../db/provisionamento-dono';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import { auditoria, empresas, sessoes, suporteRegistros, tentativasLogin, usuarios } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { MSG_LOGIN_INVALIDO, MSG_PEDIDO_RESET } from './auth.service';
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

      const reautenticar = await fetch(`${base}/api/auth/reautenticar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ senha: senhaAdmin }),
      });
      expect(reautenticar.status).toBe(200);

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

      // Reset pelo admin exige reautenticação recente (a feita para criar o usuário já venceu)
      await banco.db.update(sessoes).set({ reautenticadoEm: new Date(Date.now() - 6 * 60_000) });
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
      expect(resReplay.status).toBe(400);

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
      expect(resRec2.status).toBe(400);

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

  describe('ataques com a senha vazada e ciclo de vida do usuário', () => {
    const SENHA = 'SenhaAtaque12345!';
    let app: Awaited<ReturnType<typeof criarAppDeTeste>>['app'];
    let base: string;
    let tenantId: string;

    beforeEach(async () => {
      ({ app, base } = await criarAppDeTeste(urlRuntime));
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'atk', nome: 'Ataque', estado: 'ATIVA', limiteUsuarios: 3 })
        .returning();
      tenantId = emp.id;
      await banco.db.insert(usuarios).values({
        tenantId,
        nome: 'Admin',
        email: 'admin@atk.local',
        senhaHash: await hashSenha(SENHA),
        perfil: 'ADMIN',
        mfaObrigatorio: true,
      });
    });
    afterEach(() => app.close());

    const chamar = async (metodo: string, rota: string, token?: string, corpo?: unknown) => {
      const r = await fetch(`${base}/api${rota}`, {
        method: metodo,
        headers: {
          ...(corpo ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
      return { status: r.status, corpo: (await r.json()) as Record<string, never> };
    };
    const entrar = async (email = 'admin@atk.local', senha = SENHA) =>
      (await chamar('POST', '/auth/login', undefined, { codigoEmpresa: 'atk', email, senha })).corpo
        .accessToken as string;
    const codigo = (segredo: string, delta = 0) =>
      gerarCodigoTotpParaPasso(segredo, passoTotpParaTimestamp(Date.now()) + delta);
    const ativarMfa = async (token: string) => {
      const { segredo } = (await chamar('POST', '/auth/mfa/iniciar', token)).corpo as unknown as { segredo: string };
      const r = await chamar('POST', '/auth/mfa/confirmar', token, { codigo: codigo(segredo, -1) });
      expect(r.status).toBe(200);
      return { segredo, codigos: r.corpo.codigosRecuperacao as string[] };
    };
    const admin = async () => (await banco.db.select().from(usuarios).where(eq(usuarios.email, 'admin@atk.local')))[0];

    it('mfa/confirmar não substitui a verificação e trocar-senha exige o segundo fator', async () => {
      const { segredo } = await ativarMfa(await entrar());
      const atacante = await entrar();

      expect((await chamar('POST', '/auth/mfa/confirmar', atacante, { codigo: codigo(segredo) })).status).toBe(400);
      expect((await chamar('GET', '/usuarios', atacante)).status).toBe(403);

      const troca = await chamar('POST', '/auth/trocar-senha', atacante, {
        senhaAtual: SENHA,
        novaSenha: 'OutraSenhaForte123!',
      });
      expect(troca.status).toBe(403);
      expect(troca.corpo.codigo).toBe('MFA_OBRIGATORIO');
    });

    it('tentativas paralelas somam no bloqueio e código de recuperação vale uma única vez', async () => {
      const { codigos } = await ativarMfa(await entrar());
      const [s1, s2] = [await entrar(), await entrar()];

      const usos = await Promise.all(
        [s1, s2].map((s) => chamar('POST', '/auth/mfa/recuperar', s, { codigoRecuperacao: codigos[0] })),
      );
      expect(usos.map((u) => u.status).sort()).toEqual([200, 400]);

      await banco.db.update(usuarios).set({ mfaFalhas: 0 });
      const s3 = await entrar();
      await Promise.all(
        Array.from({ length: 5 }, () => chamar('POST', '/auth/mfa/verificar', s3, { codigo: '000000' })),
      );
      const linha = await admin();
      expect(linha.mfaFalhas).toBe(5);
      expect(linha.mfaBloqueadoAte).not.toBeNull();
    });

    it('reconfigurar mantém o autenticador atual até confirmar o novo', async () => {
      const token = await entrar();
      const { segredo } = await ativarMfa(token);
      const outraSessao = await entrar();

      const novo = (await chamar('POST', '/auth/mfa/reconfigurar', token)).corpo.segredo as string;
      expect(await admin()).toMatchObject({ mfaAtivo: true, mfaSegredo: segredo });
      expect((await chamar('POST', '/auth/mfa/verificar', outraSessao, { codigo: codigo(segredo) })).status).toBe(200);

      expect((await chamar('POST', '/auth/mfa/confirmar', token, { codigo: codigo(novo) })).status).toBe(200);
      expect(await admin()).toMatchObject({ mfaAtivo: true, mfaSegredo: novo, mfaSegredoPendente: null });
      expect((await chamar('GET', '/usuarios', outraSessao)).status).toBe(401);
      expect((await chamar('GET', '/usuarios', token)).status).toBe(200);
    });

    it('quem não é obrigado a ter MFA só cadastra autenticador depois de confirmar a senha', async () => {
      await banco.db.insert(usuarios).values({
        tenantId,
        nome: 'Operador',
        email: 'op@atk.local',
        senhaHash: await hashSenha(SENHA),
        perfil: 'LOGISTICA',
      });
      const token = await entrar('op@atk.local');
      await banco.db.update(sessoes).set({ reautenticadoEm: null });
      const recusa = await chamar('POST', '/auth/mfa/iniciar', token);
      expect(recusa.status).toBe(403);
      expect(recusa.corpo.codigo).toBe('REAUTENTICACAO_OBRIGATORIA');

      expect((await chamar('POST', '/auth/reautenticar', token, { senha: SENHA })).status).toBe(200);
      expect((await chamar('POST', '/auth/mfa/iniciar', token)).status).toBe(200);
    });

    it('reautenticar bloqueia após 5 senhas erradas', async () => {
      const token = await entrar();
      await ativarMfa(token);
      const status: number[] = [];
      for (let i = 0; i < 6; i++) {
        status.push((await chamar('POST', '/auth/reautenticar', token, { senha: 'senha-errada-123' })).status);
      }
      expect(status).toEqual([400, 400, 400, 400, 429, 429]);
      // errar a senha não derruba a sessão
      expect((await chamar('GET', '/auth/me', token)).status).toBe(200);
    });

    it('falhas de login paralelas são todas contadas', async () => {
      await Promise.all(Array.from({ length: 5 }, () => entrar('admin@atk.local', 'senha-errada-123')));
      const linhas = await banco.db.select().from(tentativasLogin);
      expect(linhas.map((l) => l.falhas)).toEqual([5, 5]); // uma por origem, outra pela conta
      expect(linhas.filter((l) => l.bloqueadoAte)).toHaveLength(1);
    });

    it('admin desativa, muda perfil e reseta MFA de não-admin; criação paralela respeita o limite', async () => {
      const token = await entrar();
      await ativarMfa(token); // confirma o MFA e já conta como reautenticação

      const novo = (n: number) => ({ nome: `Operador ${n}`, email: `op${n}@atk.local`, perfil: 'LOGISTICA' });
      const criacoes = await Promise.all([1, 2, 3, 4].map((n) => chamar('POST', '/usuarios', token, novo(n))));
      expect(criacoes.map((r) => r.status).sort()).toEqual([201, 201, 422, 422]);

      const criado = criacoes.find((r) => r.status === 201)!.corpo as unknown as {
        usuario: { id: number; email: string };
        senhaTemporaria: string;
      };
      const rota = `/usuarios/${criado.usuario.id}`;
      const sessaoOperador = await entrar(criado.usuario.email, criado.senhaTemporaria);
      expect(sessaoOperador).toBeTruthy();

      await banco.db
        .update(usuarios)
        .set({ mfaAtivo: true, mfaSegredo: 'X' })
        .where(eq(usuarios.id, criado.usuario.id));
      expect((await chamar('POST', `${rota}/reset-mfa`, token)).status).toBe(200);
      expect((await chamar('GET', '/auth/me', sessaoOperador)).status).toBe(401);

      expect((await chamar('POST', '/usuarios', token, { ...novo(9), nome: '   ' })).status).toBe(400);
      const reautenticado = { reautenticadoEm: new Date() };
      await banco.db.update(sessoes).set({ reautenticadoEm: new Date(Date.now() - 6 * 60_000) });
      expect((await chamar('POST', '/usuarios', token, novo(9))).corpo.codigo).toBe('REAUTENTICACAO_OBRIGATORIA');
      await banco.db.update(sessoes).set(reautenticado);

      expect((await chamar('PATCH', rota, token, { ativo: false, perfil: 'AUDITOR' })).corpo).toMatchObject({
        ativo: false,
        perfil: 'AUDITOR',
      });
      expect(await entrar(criado.usuario.email, criado.senhaTemporaria)).toBeUndefined();

      // a vaga liberada pode ser usada, e reativar volta a respeitar o limite
      expect((await chamar('POST', '/usuarios', token, novo(5))).status).toBe(201);
      expect((await chamar('PATCH', rota, token, { ativo: true })).status).toBe(422);

      expect((await chamar('PATCH', rota, token, { perfil: 'ADMIN' })).status).toBe(400);
      expect((await chamar('PATCH', rota, token, { ativo: null })).status).toBe(400);
      expect((await chamar('PATCH', rota, token, {})).status).toBe(400);
      expect((await chamar('PATCH', `/usuarios/${(await admin()).id}`, token, { ativo: false })).status).toBe(403);
    });

    it('admin edita nome e e-mail: exige senha recente, e-mail livre e só derruba sessão se o acesso mudar', async () => {
      const token = await entrar();
      await ativarMfa(token);
      const criado = (
        await chamar('POST', '/usuarios', token, { nome: 'Operador', email: 'op@atk.local', perfil: 'LOGISTICA' })
      ).corpo as unknown as { usuario: { id: number }; senhaTemporaria: string };
      const rota = `/usuarios/${criado.usuario.id}`;
      const sessaoOperador = await entrar('op@atk.local', criado.senhaTemporaria);

      expect((await chamar('PATCH', rota, token, { nome: '  Operador Novo ' })).corpo).toMatchObject({
        nome: 'Operador Novo',
        email: 'op@atk.local',
      });
      expect((await chamar('GET', '/auth/me', sessaoOperador)).status).toBe(200);

      expect((await chamar('PATCH', rota, token, { nome: '   ', ativo: true })).status).toBe(400);
      expect((await chamar('PATCH', rota, token, { email: 'sem-arroba' })).status).toBe(400);
      expect((await chamar('PATCH', rota, token, { email: 'ADMIN@atk.local' })).corpo.codigo).toBe(
        'EMAIL_JA_CADASTRADO',
      );

      expect((await chamar('PATCH', rota, token, { email: 'Novo@atk.local' })).corpo.email).toBe('novo@atk.local');
      expect((await chamar('GET', '/auth/me', sessaoOperador)).status).toBe(401);
      expect(await entrar('op@atk.local', criado.senhaTemporaria)).toBeUndefined();
      expect(await entrar('novo@atk.local', criado.senhaTemporaria)).toBeTruthy();

      const { itens } = (await chamar('GET', '/auditoria?acao=USUARIO_ATUALIZADO', token)).corpo as unknown as {
        itens: { estadoNovo: object }[];
      };
      expect(itens.map((i) => i.estadoNovo)).toEqual([
        { perfil: 'LOGISTICA', ativo: true, camposAlterados: ['email'] },
        { perfil: 'LOGISTICA', ativo: true, camposAlterados: ['nome'] },
      ]);

      await banco.db.update(sessoes).set({ reautenticadoEm: new Date(Date.now() - 6 * 60_000) });
      expect((await chamar('PATCH', rota, token, { nome: 'Outro' })).corpo.codigo).toBe('REAUTENTICACAO_OBRIGATORIA');
    });

    it('excluir tira o acesso e a pessoa da lista, libera vaga e e-mail e mantém o nome no histórico', async () => {
      const token = await entrar();
      await ativarMfa(token);
      const criar = async (n: number) =>
        chamar('POST', '/usuarios', token, { nome: `Operador ${n}`, email: `op${n}@atk.local`, perfil: 'LOGISTICA' });
      const criado = (await criar(1)).corpo as unknown as { usuario: { id: number }; senhaTemporaria: string };
      expect((await criar(2)).status).toBe(201);
      expect((await criar(3)).status).toBe(422); // limite de 3 ativos
      const rota = `/usuarios/${criado.usuario.id}`;
      const sessaoOperador = await entrar('op1@atk.local', criado.senhaTemporaria);

      await banco.db.update(sessoes).set({ reautenticadoEm: new Date(Date.now() - 6 * 60_000) });
      expect((await chamar('DELETE', rota, token)).corpo.codigo).toBe('REAUTENTICACAO_OBRIGATORIA');
      await banco.db.update(sessoes).set({ reautenticadoEm: new Date() });

      expect((await chamar('DELETE', `/usuarios/${(await admin()).id}`, token)).status).toBe(403);
      expect((await chamar('DELETE', rota, sessaoOperador)).status).toBe(403);
      expect((await chamar('DELETE', rota, token)).status).toBe(200);

      expect((await chamar('GET', '/auth/me', sessaoOperador)).status).toBe(401);
      expect(await entrar('op1@atk.local', criado.senhaTemporaria)).toBeUndefined();
      const lista = (await chamar('GET', '/usuarios', token)).corpo as unknown as { nome: string }[];
      expect(lista.map((u) => u.nome).sort()).toEqual(['Admin', 'Operador 2']);

      // excluído não volta por nenhuma das outras ações
      expect((await chamar('PATCH', rota, token, { ativo: true })).status).toBe(404);
      expect((await chamar('POST', `${rota}/reset-senha`, token)).status).toBe(404);
      expect((await chamar('DELETE', rota, token)).status).toBe(404);

      const [linha] = await banco.db.select().from(usuarios).where(eq(usuarios.id, criado.usuario.id));
      expect(linha).toMatchObject({ nome: 'Operador 1', ativo: false, email: `excluido:${linha.id}` });

      // o e-mail e a vaga servem para uma conta nova
      const deNovo = (await criar(1)).corpo as unknown as { usuario: { id: number } };
      expect(deNovo.usuario.id).not.toBe(criado.usuario.id);
    });

    describe('esqueci a senha', () => {
      const pedir = (email: string, codigoEmpresa = 'atk') =>
        chamar('POST', '/auth/esqueci-senha', undefined, { codigoEmpresa, email });
      const pedidosNaAuditoria = () =>
        banco.db.select().from(auditoria).where(eq(auditoria.acao, 'RESET_SENHA_SOLICITADO'));
      const operador = async (extra: Partial<typeof usuarios.$inferInsert> = {}) => {
        const [linha] = await banco.db
          .insert(usuarios)
          .values({
            tenantId,
            nome: 'Operador',
            email: 'op@atk.local',
            senhaHash: await hashSenha(SENHA),
            perfil: 'LOGISTICA',
            ...extra,
          })
          .returning();
        return linha;
      };
      const pedidoDe = async (id: number) =>
        (await banco.db.select().from(usuarios).where(eq(usuarios.id, id)))[0].resetSolicitadoEm;

      it('cria um só pedido, não mexe em senha nem sessão, e o reset do ADMIN encerra', async () => {
        const { id } = await operador();
        const sessaoOperador = await entrar('op@atk.local');

        const respostas = await Promise.all([pedir('op@atk.local'), pedir(' OP@atk.local ')]);
        for (const r of respostas) expect(r).toEqual({ status: 200, corpo: { message: MSG_PEDIDO_RESET } });
        await vi.waitFor(async () => expect(await pedidoDe(id)).not.toBeNull(), 5000);
        await pedir('op@atk.local');
        await new Promise((ok) => setTimeout(ok, 500));
        expect(await pedidosNaAuditoria()).toMatchObject([
          { alvoId: String(id), autorTipo: 'SISTEMA', autorUsuarioId: null },
        ]);
        expect((await chamar('GET', '/auth/me', sessaoOperador)).status).toBe(200);

        const token = await entrar();
        await ativarMfa(token);
        const naLista = async () =>
          (
            (await chamar('GET', '/usuarios', token)).corpo as unknown as { id: number; resetSolicitadoEm: string }[]
          ).find((u) => u.id === id)?.resetSolicitadoEm;
        expect(await naLista()).toBeTruthy();
        expect((await chamar('POST', `/usuarios/${id}/reset-senha`, token)).status).toBe(200);
        expect(await naLista()).toBeNull();
      });

      it('entrar com a senha atual encerra o pedido feito por outra pessoa', async () => {
        const { id } = await operador({ resetSolicitadoEm: new Date() });
        expect(await entrar('op@atk.local', 'senha-errada-123')).toBeUndefined();
        expect(await pedidoDe(id)).not.toBeNull();
        expect(await entrar('op@atk.local')).toBeTruthy();
        expect(await pedidoDe(id)).toBeNull();
      });

      it('responde igual para conta e empresa inexistentes ou desativada, sem registrar nada, e limita por IP', async () => {
        const { id } = await operador({ ativo: false });
        const respostas = [
          await pedir('ninguem@atk.local'),
          await pedir('op@atk.local'),
          await pedir('op@atk.local', 'nao-existe'),
        ];
        for (const r of respostas) expect(r).toEqual({ status: 200, corpo: { message: MSG_PEDIDO_RESET } });
        await new Promise((ok) => setTimeout(ok, 500));
        expect(await pedidoDe(id)).toBeNull();
        expect(await pedidosNaAuditoria()).toHaveLength(0);

        await pedir('ninguem@atk.local');
        await pedir('ninguem@atk.local');
        expect((await pedir('ninguem@atk.local')).status).toBe(429);
      });

      it('para ADMIN abre um único chamado de suporte, que a redefinição pelo dono encerra', async () => {
        const chamados = () => banco.db.select().from(suporteRegistros);
        expect(await pedir('admin@atk.local')).toEqual({ status: 200, corpo: { message: MSG_PEDIDO_RESET } });
        await vi.waitFor(async () => expect(await chamados()).toHaveLength(1), 5000);
        await pedir('admin@atk.local');
        await new Promise((ok) => setTimeout(ok, 500));
        expect(await chamados()).toMatchObject([{ tipo: 'SUPORTE', status: 'ABERTO', tenantId }]);
        expect((await admin()).resetSolicitadoEm).toBeNull();
        expect(await entrar()).toBeTruthy();

        await redefinirAdminDono(banco.db, {
          codigoEmpresa: 'atk',
          emailAdmin: 'admin@atk.local',
          motivo: 'Identidade conferida por telefone',
          resetarMfa: false,
          confirmacao: 'REDEFINIR_ADMIN:atk:admin@atk.local',
        });
        expect(await chamados()).toMatchObject([{ status: 'RESOLVIDO' }]);
      });
    });
  });
});
