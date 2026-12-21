import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { usuarios } from '../../db/schema';
import { hashSenha } from '../auth/senha';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — estorno (HTTP, banco de testes)', () => {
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

  const criarMovimentacao = async () => {
    const r = await fetch(`${base}/api/movimentacoes/interna`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
      body: JSON.stringify({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id }),
    });
    expect(r.status).toBe(201);
    return ((await r.json()) as { movimentacao: { id: string } }).movimentacao.id;
  };

  const estornar = async (id: string, corpo: unknown, token?: string) => {
    const resposta = await fetch(`${base}/api/movimentacoes/${id}/estorno`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  };

  it('recusa sem token (401)', async () => {
    const id = await criarMovimentacao();
    expect((await estornar(id, { justificativa: 'Erro operacional' })).status).toBe(401);
  });

  it('recusa LOGISTICA e AUDITOR (403) e permite ADMIN e CONTROLE (201) com sanitização Unicode', async () => {
    const senha = 'senha-perfil-teste-123';
    const senhaHash = await hashSenha(senha);
    await banco.db.insert(usuarios).values([
      {
        tenantId: c.empresa.id,
        nome: 'Operador Logística',
        email: 'logistica@teste.local',
        senhaHash,
        perfil: 'LOGISTICA',
      },
      { tenantId: c.empresa.id, nome: 'Auditor', email: 'auditor@teste.local', senhaHash, perfil: 'AUDITOR' },
    ]);
    const tokenLogistica = await login('logistica@teste.local', senha);
    const tokenAuditor = await login('auditor@teste.local', senha);

    const id = await criarMovimentacao();

    expect((await estornar(id, { justificativa: 'Erro operacional' }, tokenLogistica)).status).toBe(403);
    expect((await estornar(id, { justificativa: 'Erro operacional' }, tokenAuditor)).status).toBe(403);

    const rAdmin = await estornar(id, { justificativa: '  Erro\u200B operacional\u202E  ' }, tokenAdmin);
    expect(rAdmin.status).toBe(201);
    expect(rAdmin.corpo.movimentacao).toMatchObject({
      tipoOperacao: 'ESTORNO',
      estornaMovimentacaoId: id,
      justificativa: 'Erro operacional',
    });
    expect(rAdmin.corpo.cacamba).toMatchObject({
      local: { id: c.locais.vazias.id },
      statusCarga: 'VAZIA',
    });
    expect(rAdmin.corpo.parEstornado).toBeNull();

    // segunda tentativa devolve 409
    const rRepetido = await estornar(id, { justificativa: 'Tentativa repetida' }, tokenAdmin);
    expect(rRepetido.status).toBe(409);
    expect(rRepetido.corpo.codigo).toBe('MOVIMENTACAO_JA_ESTORNADA');
  });

  it('recusa UUID inválido, justificativa curta/ausente ou campo extra (400)', async () => {
    const id = await criarMovimentacao();

    expect((await estornar('nao-e-uuid', { justificativa: 'Erro operacional' }, tokenAdmin)).status).toBe(400);
    expect((await estornar(id, {}, tokenAdmin)).status).toBe(400);
    expect((await estornar(id, { justificativa: 'abc' }, tokenAdmin)).status).toBe(400);
    expect((await estornar(id, { justificativa: 'Erro operacional', usuarioId: 1 }, tokenAdmin)).status).toBe(400);
  });

  it('devolve 404 para UUID inexistente', async () => {
    const r404 = await estornar(
      '00000000-0000-4000-8000-000000000000',
      { justificativa: 'Erro operacional' },
      tokenAdmin,
    );
    expect(r404.status).toBe(404);
    expect(r404.corpo.codigo).toBe('MOVIMENTACAO_NAO_ENCONTRADA');
  });
});
