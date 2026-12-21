import type { INestApplication } from '@nestjs/common';
import { count } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { movimentacoes, usuarios } from '../../db/schema';
import { hashSenha } from '../auth/senha';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — movimentação interna (HTTP, banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let app: INestApplication;
  let base: string;
  let tokenAdmin: string;
  let c: Cenario;

  const login = async (email: string, senha: string) => {
    const resposta = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa: EMPRESA_DE_TESTE, email, senha }),
    });
    expect(resposta.status).toBe(200);
    return ((await resposta.json()) as { accessToken: string }).accessToken;
  };

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await banco.limpar();
    c = await criarCenario(banco.db);
    ({ app, base } = await criarAppDeTeste(banco.url));
    tokenAdmin = await login(EMAIL_DE_TESTE, SENHA_DE_TESTE);
  });
  beforeEach(async () => {
    await banco.limpar();
    c = await criarCenario(banco.db, tokenAdmin);
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
  });

  const chamar = async (corpo: unknown, token?: string) => {
    const resposta = await fetch(`${base}/api/movimentacoes/interna`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  };
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

  it('recusa sem token (401)', async () => {
    const r = await chamar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id });
    expect(r.status).toBe(401);
    expect(await totalMovimentacoes()).toBe(0);
  });

  it('permite ADMIN, CONTROLE e LOGISTICA (201)', async () => {
    const senha = 'senha-perfil-teste-123';
    const senhaHash = await hashSenha(senha);
    await banco.db.insert(usuarios).values([
      {
        tenantId: c.empresa.id,
        nome: 'Operador Controle',
        email: 'controle@teste.local',
        senhaHash,
        perfil: 'CONTROLE',
      },
      {
        tenantId: c.empresa.id,
        nome: 'Operador Logística',
        email: 'logistica@teste.local',
        senhaHash,
        perfil: 'LOGISTICA',
      },
    ]);
    const tokenBalanca = await login('controle@teste.local', senha);
    const tokenCampo = await login('logistica@teste.local', senha);

    const rAdmin = await chamar(
      { cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id, observacao: '  Aju\u200Bste\u202E  ' },
      tokenAdmin,
    );
    expect(rAdmin.status).toBe(201);
    expect(rAdmin.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'MOVIMENTACAO_INTERNA',
      localOrigem: { nome: 'Pátio Vazias' },
      localDestino: { nome: 'Pátio Misto' },
      observacao: 'Ajuste',
    });

    const rBalanca = await chamar({ cacambaId: c.cacambas.r2.id, localDestinoId: c.locais.misto.id }, tokenBalanca);
    expect(rBalanca.status).toBe(201);

    const rCampo = await chamar({ cacambaId: c.cacambas.p1.id, localDestinoId: c.locais.misto.id }, tokenCampo);
    expect(rCampo.status).toBe(201);
    expect(await totalMovimentacoes()).toBe(3);
  });

  it('recusa corpo inválido ou campo não permitido (400)', async () => {
    const rFaltando = await chamar({ cacambaId: c.cacambas.r1.id }, tokenAdmin);
    expect(rFaltando.status).toBe(400);

    const rExtra = await chamar(
      { cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id, usuarioId: 999, bloqueada: false },
      tokenAdmin,
    );
    expect(rExtra.status).toBe(400);
    expect(await totalMovimentacoes()).toBe(0);
  });

  it('devolve 404, 409 e 422 com código de erro', async () => {
    const r404 = await chamar({ cacambaId: 999999, localDestinoId: c.locais.misto.id }, tokenAdmin);
    expect(r404.status).toBe(404);
    expect(r404.corpo.codigo).toBe('CACAMBA_NAO_ENCONTRADA');

    const r409 = await chamar({ cacambaId: c.cacambas.naSub.id, localDestinoId: c.locais.misto.id }, tokenAdmin);
    expect(r409.status).toBe(409);
    expect(r409.corpo.codigo).toBe('CACAMBA_NA_SUBCONTRATADA');

    const r422 = await chamar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.cheias.id }, tokenAdmin);
    expect(r422.status).toBe(422);
    expect(r422.corpo.codigo).toBe('LOCAL_INADEQUADO');
  });
});
