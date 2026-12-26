import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { usuarios } from '../../db/schema';
import { hashSenha } from '../auth/senha';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario, EMAIL_DE_TESTE, EMPRESA_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de movimentações — preenchimento da NF da venda (HTTP, banco de testes)', () => {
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

  const criarVendaSemNf = async () => {
    const r = await fetch(`${base}/api/movimentacoes/venda-coleta`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
      body: JSON.stringify({
        cacambaId: c.cacambas.cheia.id,
        materialId: c.materiais.material1.id,
        pesoBrutoKg: 12410,
      }),
    });
    expect(r.status).toBe(201);
    return ((await r.json()) as { movimentacao: { id: string } }).movimentacao.id;
  };

  const patchNf = async (id: string, corpo: unknown, token?: string, sufixo = '') => {
    const resposta = await fetch(`${base}/api/movimentacoes/${id}/nf-venda${sufixo}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  };

  it('recusa sem token (401)', async () => {
    const vendaId = await criarVendaSemNf();
    const r = await patchNf(vendaId, { numeroNf: '98765' });
    expect(r.status).toBe(401);
  });

  it('recusa AUDITOR (403) e permite CONTROLE, LOGISTICA e ADMIN (200) com sanitização Unicode', async () => {
    const senha = 'senha-perfil-teste-123';
    const senhaHash = await hashSenha(senha);
    await banco.db.insert(usuarios).values([
      {
        tenantId: c.empresa.id,
        nome: 'Operador Balança',
        email: 'controle@teste.local',
        senhaHash,
        perfil: 'CONTROLE',
      },
      { tenantId: c.empresa.id, nome: 'Auditor', email: 'auditor@teste.local', senhaHash, perfil: 'AUDITOR' },
    ]);
    const tokenBalanca = await login('controle@teste.local', senha);
    const tokenCampo = await login('auditor@teste.local', senha);

    const vendaId = await criarVendaSemNf();

    const rCampo = await patchNf(vendaId, { numeroNf: '98765' }, tokenCampo);
    expect(rCampo.status).toBe(403);

    const rBalanca = await patchNf(vendaId, { numeroNf: '  NF\u200B-98765\u202E  ' }, tokenBalanca);
    expect(rBalanca.status).toBe(200);
    expect(rBalanca.corpo.movimentacao).toMatchObject({
      id: vendaId,
      numeroNf: 'NF-98765',
      nfPreenchidaPor: { nome: 'Operador Balança' },
    });
    expect(rBalanca.corpo.movimentacao.nfPreenchidaEm).toBeTruthy();

    // segunda tentativa já preenchida devolve 409
    const rRepetida = await patchNf(vendaId, { numeroNf: '99999' }, tokenAdmin);
    expect(rRepetida.status).toBe(409);
    expect(rRepetida.corpo.codigo).toBe('NF_VENDA_JA_PREENCHIDA');
  });

  it('correção: 401 sem token, 403 para LOGISTICA e AUDITOR, 200 para CONTROLE e ADMIN', async () => {
    const senha = 'senha-perfil-teste-123';
    const senhaHash = await hashSenha(senha);
    const perfis = ['LOGISTICA', 'AUDITOR', 'CONTROLE'] as const;
    await banco.db.insert(usuarios).values(
      perfis.map((perfil) => ({
        tenantId: c.empresa.id,
        nome: perfil,
        email: `${perfil.toLowerCase()}@teste.local`,
        senhaHash,
        perfil,
      })),
    );
    const vendaId = await criarVendaSemNf();
    await patchNf(vendaId, { numeroNf: '100' }, tokenAdmin);
    const corrigir = (numeroNf: string, token?: string) =>
      patchNf(vendaId, { numeroNf, justificativa: 'Número digitado errado' }, token, '/correcao');

    expect((await corrigir('200')).status).toBe(401);
    expect((await corrigir('200', await login('logistica@teste.local', senha))).status).toBe(403);
    expect((await corrigir('200', await login('auditor@teste.local', senha))).status).toBe(403);
    const r = await corrigir('200', await login('controle@teste.local', senha));
    expect(r.status).toBe(200);
    expect(r.corpo.movimentacao).toMatchObject({ numeroNf: '200', nfPreenchidaPor: { nome: 'CONTROLE' } });
    expect((await corrigir('300', tokenAdmin)).status).toBe(200);
  });

  it('correção: 400 sem justificativa, com ela curta ou com campo extra; 404 para venda inexistente', async () => {
    const vendaId = await criarVendaSemNf();
    await patchNf(vendaId, { numeroNf: '100' }, tokenAdmin);
    const valido = { numeroNf: '200', justificativa: 'Número digitado errado' };
    for (const corpo of [
      { numeroNf: '200' },
      { ...valido, justificativa: '  abc  ' },
      { ...valido, numeroNf: '<b>1</b>' },
      { ...valido, pesoBrutoKg: 1 },
    ]) {
      expect((await patchNf(vendaId, corpo, tokenAdmin, '/correcao')).status).toBe(400);
    }
    const r404 = await patchNf('00000000-0000-4000-8000-000000000000', valido, tokenAdmin, '/correcao');
    expect(r404.status).toBe(404);
  });

  it('recusa UUID inválido, numeroNf inválido ou campo extra (400)', async () => {
    const vendaId = await criarVendaSemNf();

    expect((await patchNf('nao-e-uuid', { numeroNf: '98765' }, tokenAdmin)).status).toBe(400);
    expect((await patchNf(vendaId, { numeroNf: '' }, tokenAdmin)).status).toBe(400);
    expect((await patchNf(vendaId, { numeroNf: '<script>1</script>' }, tokenAdmin)).status).toBe(400);
    expect((await patchNf(vendaId, { numeroNf: '98765', pesoBrutoKg: 1 }, tokenAdmin)).status).toBe(400);
  });

  it('devolve 404 para UUID inexistente e 409 para movimentação que não é venda', async () => {
    const r404 = await patchNf('00000000-0000-4000-8000-000000000000', { numeroNf: '98765' }, tokenAdmin);
    expect(r404.status).toBe(404);
    expect(r404.corpo.codigo).toBe('MOVIMENTACAO_NAO_ENCONTRADA');

    const rSaida = await fetch(`${base}/api/movimentacoes/saida-vazia`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
      body: JSON.stringify({
        cacambaId: c.cacambas.r1.id,
        subcontratadaId: c.subcontratadas.sub1.id,
        materialId: c.materiais.material1.id,
      }),
    });
    const saidaId = ((await rSaida.json()) as { movimentacao: { id: string } }).movimentacao.id;

    const r409 = await patchNf(saidaId, { numeroNf: '98765' }, tokenAdmin);
    expect(r409.status).toBe(409);
    expect(r409.corpo.codigo).toBe('MOVIMENTACAO_NAO_E_VENDA');
  });
});
