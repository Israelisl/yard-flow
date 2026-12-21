import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { usuarios } from '../../db/schema';
import { hashSenha } from '../auth/senha';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de programações de coleta (HTTP, banco de testes)', () => {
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

  it('recusa sem token (401)', async () => {
    const r = await fetch(`${base}/api/programacoes`);
    expect(r.status).toBe(401);
  });

  it('LOGISTICA pode ler (200) mas recebe 403 ao criar ou cancelar; CONTROLE e ADMIN criam e cancelam', async () => {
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

    const rGetCampo = await fetch(`${base}/api/programacoes`, {
      headers: { authorization: `Bearer ${tokenCampo}` },
    });
    expect(rGetCampo.status).toBe(200);

    const payload = {
      cacambaId: c.cacambas.cheia.id,
      compradoraId: c.compradoras.A.id,
      dataPrevista: '2026-12-20',
    };
    const rPostCampo = await fetch(`${base}/api/programacoes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenCampo}` },
      body: JSON.stringify(payload),
    });
    expect(rPostCampo.status).toBe(403);

    const rPostBalanca = await fetch(`${base}/api/programacoes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenBalanca}` },
      body: JSON.stringify(payload),
    });
    expect(rPostBalanca.status).toBe(201);
    const criada = (await rPostBalanca.json()) as { id: number };

    const rCancelCampo = await fetch(`${base}/api/programacoes/${criada.id}/cancelar`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenCampo}` },
    });
    expect(rCancelCampo.status).toBe(403);

    const rCancelAdmin = await fetch(`${base}/api/programacoes/${criada.id}/cancelar`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenAdmin}` },
    });
    expect(rCancelAdmin.status).toBe(200);
    expect(((await rCancelAdmin.json()) as { status: string }).status).toBe('CANCELADA');
  });
});
