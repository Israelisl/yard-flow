import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { empresas, usuarios } from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { AuthService, MSG_LOGIN_INVALIDO } from './auth.service';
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

    // mais 15 de IPs variados (total 20) -> bloqueia alfa para IP desconhecido; beta continua entrando
    for (let i = 0; i < 15; i++) {
      await expect(authService.login('alfa', email, 'SenhaErrada123!', `198.51.100.${10 + i}`)).rejects.toThrow(
        MSG_LOGIN_INVALIDO,
      );
    }

    await expect(authService.login('alfa', email, senha, '198.51.100.99')).rejects.toThrow(/Muitas tentativas/);

    const loginBeta = await authService.login('beta', email, senha, '198.51.100.99');
    expect(loginBeta.usuario.nome).toBe('User Beta');

    // quem sabe só código e e-mail não deixa a pessoa para fora: o IP de onde ela já entrou passa e zera o bloqueio
    const loginAlfa = await authService.login('alfa', email, senha, '203.0.113.50');
    expect(loginAlfa.usuario.nome).toBe('User Alfa');
    expect((await authService.login('alfa', email, senha, '198.51.100.99')).usuario.nome).toBe('User Alfa');
  });
});
