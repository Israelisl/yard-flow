import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { empresas, tentativasLogin, usuarios } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { AuthService, MSG_LOGIN_INVALIDO } from './auth.service';
import { chaveTentativaLogin } from './dispositivo-login';
import { gerarSenhaTemporaria } from './mfa-totp';
import { hashSenha } from './senha';

describe('Autenticação multi-tenant por código da empresa (HTTP, banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let app: INestApplication;
  let base: string;
  let authService: AuthService;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await banco.limpar();
    ({ app, base } = await criarAppDeTeste(banco.url));
    authService = app.get(AuthService);
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
  });

  it('permite dois usuários com o mesmo e-mail em empresas diferentes e isola o login pelo código', async () => {
    const [empA, empB] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'empresa-a', nome: 'Empresa A', estado: 'ATIVA' },
        { codigo: 'empresa-b', nome: 'Empresa B', estado: 'ATIVA' },
      ])
      .returning();

    const senhaA = 'SenhaEmpresaA123!';
    const senhaB = 'SenhaEmpresaB123!';
    const emailIgual = 'operador@exemplo.com';

    await banco.db.insert(usuarios).values([
      { tenantId: empA.id, nome: 'Operador A', email: emailIgual, senhaHash: await hashSenha(senhaA), perfil: 'ADMIN' },
      { tenantId: empB.id, nome: 'Operador B', email: emailIgual, senhaHash: await hashSenha(senhaB), perfil: 'ADMIN' },
    ]);

    const resA = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa: 'empresa-a', email: emailIgual, senha: senhaA }),
    });
    expect(resA.status).toBe(200);
    const corpoA = (await resA.json()) as { accessToken: string; usuario: { nome: string } };
    expect(corpoA.usuario.nome).toBe('Operador A');

    const resB = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa: 'empresa-b', email: emailIgual, senha: senhaB }),
    });
    expect(resB.status).toBe(200);
    const corpoB = (await resB.json()) as { accessToken: string; usuario: { nome: string } };
    expect(corpoB.usuario.nome).toBe('Operador B');

    // Senha da empresa A não funciona na empresa B
    const resCruzado = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa: 'empresa-b', email: emailIgual, senha: senhaA }),
    });
    expect(resCruzado.status).toBe(401);
    expect(((await resCruzado.json()) as { message: string }).message).toBe(MSG_LOGIN_INVALIDO);

    // Suspender a empresa A derruba a validação do token já emitido
    await banco.db.update(empresas).set({ estado: 'SUSPENSA' }).where(eq(empresas.id, empA.id));
    const resMeA = await fetch(`${base}/api/auth/me`, {
      headers: { authorization: `Bearer ${corpoA.accessToken}` },
    });
    expect(resMeA.status).toBe(401);

    // Empresa B continua autenticada normalmente
    const resMeB = await fetch(`${base}/api/auth/me`, {
      headers: { authorization: `Bearer ${corpoB.accessToken}` },
    });
    expect(resMeB.status).toBe(200);
    expect(await resMeB.json()).toMatchObject({ nome: 'Operador B', empresa: 'Empresa B' });
  });

  it('devolve erro uniforme para empresa inexistente, empresa suspensa e senha errada, e isola bloqueio persistido por empresa', async () => {
    const [empA, empB, empSuspensa] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'alfa', nome: 'Alfa', estado: 'ATIVA' },
        { codigo: 'beta', nome: 'Beta', estado: 'ATIVA' },
        { codigo: 'gama', nome: 'Gama', estado: 'SUSPENSA' },
      ])
      .returning();

    const senha = 'SenhaValida12345!';
    const email = 'mesmo@exemplo.com';
    const hash = await hashSenha(senha);
    await banco.db.insert(usuarios).values([
      { tenantId: empA.id, nome: 'User Alfa', email, senhaHash: hash, perfil: 'ADMIN' },
      { tenantId: empB.id, nome: 'User Beta', email, senhaHash: hash, perfil: 'ADMIN' },
      { tenantId: empSuspensa.id, nome: 'User Gama', email, senhaHash: hash, perfil: 'ADMIN' },
    ]);

    // Erro uniforme nos 3 cenários (chama service direto para não esbarrar no throttle por IP do HTTP)
    await expect(authService.login('nao-existe', email, senha, '198.51.100.1')).rejects.toThrow(MSG_LOGIN_INVALIDO);
    await expect(authService.login('gama', email, senha, '198.51.100.2')).rejects.toThrow(MSG_LOGIN_INVALIDO);
    await expect(authService.login('alfa', email, 'SenhaErrada123!', '198.51.100.3')).rejects.toThrow(
      MSG_LOGIN_INVALIDO,
    );

    // a pessoa já entrou uma vez pelo IP da empresa dela
    await authService.login('alfa', email, senha, '203.0.113.50');

    // 5 falhas de um IP bloqueiam só aquele IP para esta conta
    for (let i = 0; i < 5; i++) {
      await expect(authService.login('alfa', email, 'SenhaErrada123!', '198.51.100.200')).rejects.toThrow(
        MSG_LOGIN_INVALIDO,
      );
    }
    await expect(authService.login('alfa', email, senha, '198.51.100.200')).rejects.toThrow(/Muitas tentativas/);

    // a 20ª falha somada, de um IP qualquer, bloqueia alfa para IP desconhecido; beta continua entrando
    await banco.db
      .update(tentativasLogin)
      .set({ falhas: 19 })
      .where(eq(tentativasLogin.chaveConta, chaveTentativaLogin('alfa', email)));
    await expect(authService.login('alfa', email, 'SenhaErrada123!', '198.51.100.10')).rejects.toThrow(
      MSG_LOGIN_INVALIDO,
    );

    await expect(authService.login('alfa', email, senha, '198.51.100.99')).rejects.toThrow(/redefinir sua senha/);

    const loginBeta = await authService.login('beta', email, senha, '198.51.100.99');
    expect(loginBeta.usuario.nome).toBe('User Beta');

    // aparelho novo, IP novo, conta sob ataque: a senha temporária do reset entra mesmo assim
    const temporaria = gerarSenhaTemporaria();
    await banco.db
      .update(usuarios)
      .set({ senhaHash: await hashSenha(temporaria) })
      .where(eq(usuarios.tenantId, empA.id));
    await expect(authService.login('alfa', email, gerarSenhaTemporaria(), '198.51.100.98')).rejects.toThrow(
      MSG_LOGIN_INVALIDO,
    );
    await authService.login('alfa', email, temporaria, '198.51.100.98');
    await banco.db.update(usuarios).set({ senhaHash: hash }).where(eq(usuarios.tenantId, empA.id));
    await banco.db.insert(tentativasLogin).values({
      chaveConta: chaveTentativaLogin('alfa', email),
      falhas: 20,
      bloqueadoAte: new Date(Date.now() + 60_000),
    });
    await expect(authService.login('alfa', email, senha, '192.0.2.10')).rejects.toThrow(/Muitas tentativas/);

    // quem sabe só código e e-mail não deixa a pessoa para fora: o IP de onde ela já entrou passa e zera o bloqueio
    const loginAlfa = await authService.login('alfa', email, senha, '203.0.113.50');
    expect(loginAlfa.usuario.nome).toBe('User Alfa');
    expect((await authService.login('alfa', email, senha, '198.51.100.99')).usuario.nome).toBe('User Alfa');
  });

  it('atacante na mesma rede não tranca o navegador em que a pessoa já entrou', async () => {
    vi.stubEnv('COFRE_CHAVE_V1', 'ab'.repeat(32));
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'rede', nome: 'Rede', estado: 'ATIVA' })
        .returning();
      const [email, senha] = ['pessoa@exemplo.com', 'SenhaValida12345!'];
      const senhaHash = await hashSenha(senha);
      await banco.db
        .insert(usuarios)
        .values({ tenantId: emp.id, nome: 'Pessoa', email, senhaHash, perfil: 'LOGISTICA' });
      const entrar = async (senhaUsada: string, dispositivo?: string) => {
        const r = await fetch(`${base}/api/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ codigoEmpresa: 'rede', email, senha: senhaUsada, dispositivo }),
        });
        return { status: r.status, dispositivo: ((await r.json()) as { dispositivo?: string }).dispositivo };
      };
      const { dispositivo } = await entrar(senha);
      expect(dispositivo).toBeTruthy();

      // esgota as falhas e também o teto de 30 por minuto do IP
      const ataque: number[] = [];
      for (let i = 0; i < 32; i++) ataque.push((await entrar('SenhaErrada123!')).status);
      expect(ataque[0]).toBe(401);
      expect(ataque.slice(5).every((s) => s === 429)).toBe(true);
      expect((await entrar(senha)).status).toBe(429);
      expect((await entrar(senha, 'forjado.abc.def')).status).toBe(429);

      const legitimo = await entrar(senha, dispositivo);
      expect(legitimo.status).toBe(200);

      // comprovante furtado não dá tentativas livres
      const furtado = await Promise.all(
        Array.from({ length: 7 }, () => entrar('SenhaErrada123!', legitimo.dispositivo)),
      );
      expect(furtado.filter((r) => r.status === 401)).toHaveLength(5);
      expect(furtado.filter((r) => r.status === 429)).toHaveLength(2);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
