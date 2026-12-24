import { inflateRawSync } from 'node:zlib';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import * as schema from '../../db/schema';
import {
  auditoria,
  cacambas,
  configuracoesEmpresa,
  empresas,
  filaEspelhoPlanilha,
  integracoesEspelho,
  locais,
  movimentacoes,
  transportadoras,
  usuarios,
} from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { hashSenha } from '../auth/senha';
import { EspelhoFilaService } from '../integracoes/sheets/espelho-fila.service';

const SENHA_RUNTIME_TESTE = 'runtime_teste_exp_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_exp_2026';
const CHAVE_COFRE_TESTE = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

/** Extrai o texto XML de todas as entradas deflate de um buffer .xlsx (ZIP). */
function extrairTextoXlsx(zip: Buffer): string {
  const textos: string[] = [];
  let offset = 0;
  while (offset + 30 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50) {
    const tamanhoComp = zip.readUInt32LE(offset + 18);
    const tamanhoNome = zip.readUInt16LE(offset + 26);
    const tamanhoExtra = zip.readUInt16LE(offset + 28);
    const inicioDados = offset + 30 + tamanhoNome + tamanhoExtra;
    const comprimido = zip.subarray(inicioDados, inicioDados + tamanhoComp);
    textos.push(inflateRawSync(comprimido).toString('utf8'));
    offset = inicioDados + tamanhoComp;
  }
  return textos.join('\n');
}

describe('Exportação .xlsx por empresa, cofre AES-256-GCM e fila do espelho (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let urlRuntime: string;
  let poolRuntime: Pool;
  let espelhoFila: EspelhoFilaService;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME_TESTE, SENHA_MANUTENCAO_TESTE);
    urlRuntime = urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME_TESTE);
    poolRuntime = new Pool({ connectionString: urlRuntime, max: 2 });
    const tenantDb = new TenantDbService(drizzle(poolRuntime, { schema }));
    espelhoFila = new EspelhoFilaService(
      tenantDb,
      new AuditoriaService(tenantDb),
      new ConfigService({ COFRE_CHAVE_V1: 'ab'.repeat(32), COFRE_CHAVE_V2: CHAVE_COFRE_TESTE }),
    );
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await poolRuntime?.end();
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

  it('exportação .xlsx isola empresas, respeita teto de linhas e mascara motorista para AUDITOR', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'exp-a', nome: 'Export A', estado: 'ATIVA' },
          { codigo: 'exp-b', nome: 'Export B', estado: 'ATIVA' },
        ])
        .returning();

      const senha = 'SenhaExport12345!';
      const hash = await hashSenha(senha);
      const [uAdminA, , uAdminB] = await banco.db
        .insert(usuarios)
        .values([
          { tenantId: empA.id, nome: 'Admin A', email: 'admin@expa.local', senhaHash: hash, perfil: 'ADMIN' },
          { tenantId: empA.id, nome: 'Aud A', email: 'aud@expa.local', senhaHash: hash, perfil: 'AUDITOR' },
          { tenantId: empB.id, nome: 'Admin B', email: 'admin@expb.local', senhaHash: hash, perfil: 'ADMIN' },
        ])
        .returning();

      const [tA, tB] = await banco.db
        .insert(transportadoras)
        .values([
          { tenantId: empA.id, nome: 'Transp A' },
          { tenantId: empB.id, nome: 'Transp B' },
        ])
        .returning();
      const [lA, lB] = await banco.db
        .insert(locais)
        .values([
          { tenantId: empA.id, nome: 'Patio A', funcao: 'MISTO' },
          { tenantId: empB.id, nome: 'Patio B', funcao: 'MISTO' },
        ])
        .returning();
      const [cA, cB] = await banco.db
        .insert(cacambas)
        .values([
          {
            tenantId: empA.id,
            numero: 'R101',
            tipoRecipiente: 'ROLL_ON_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: '2400.00',
            proprietarioId: tA.id,
            localId: lA.id,
            statusCarga: 'VAZIA',
          },
          {
            tenantId: empB.id,
            numero: 'R999',
            tipoRecipiente: 'ROLL_ON_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: '2400.00',
            proprietarioId: tB.id,
            localId: lB.id,
            statusCarga: 'VAZIA',
          },
        ])
        .returning();

      await banco.db.insert(movimentacoes).values([
        {
          tenantId: empA.id,
          tipoOperacao: 'MOVIMENTACAO_INTERNA',
          cacambaId: cA.id,
          usuarioId: uAdminA.id,
          taraKg: '2400.00',
          motorista: 'Marcos Oliveira',
          justificativa: 'Entregue por Marcos Oliveira',
          observacao: 'Obs Marcos Oliveira',
        },
        {
          tenantId: empB.id,
          tipoOperacao: 'MOVIMENTACAO_INTERNA',
          cacambaId: cB.id,
          usuarioId: uAdminB.id,
          taraKg: '2400.00',
          motorista: 'Segredo Empresa B',
        },
      ]);

      const tokenAdminA = await login(base, 'exp-a', 'admin@expa.local', senha);
      const tokenAudA = await login(base, 'exp-a', 'aud@expa.local', senha);

      // AUDITOR exporta movimentacoes.xlsx -> vê Motorista 001, NUNCA vê nome real nem dados da empresa B
      const resAud = await fetch(`${base}/api/relatorios/movimentacoes.xlsx?de=2026-01-01&ate=2099-12-31`, {
        headers: { authorization: `Bearer ${tokenAudA}` },
      });
      expect(resAud.status).toBe(200);
      const xmlAud = extrairTextoXlsx(Buffer.from(await resAud.arrayBuffer()));
      expect(xmlAud).toContain('R101');
      expect(xmlAud).toContain('Motorista 001');
      expect(xmlAud).not.toContain('Marcos Oliveira');
      expect(xmlAud).not.toContain('R999');
      expect(xmlAud).not.toContain('Segredo Empresa B');

      // ADMIN exporta movimentacoes.xlsx -> vê nome real da empresa A e NUNCA vê empresa B
      const resAdmin = await fetch(`${base}/api/relatorios/movimentacoes.xlsx?de=2026-01-01&ate=2099-12-31`, {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      });
      expect(resAdmin.status).toBe(200);
      const xmlAdmin = extrairTextoXlsx(Buffer.from(await resAdmin.arrayBuffer()));
      expect(xmlAdmin).toContain('Marcos Oliveira');
      expect(xmlAdmin).not.toContain('R999');

      // 1.500 movimentações: a planilha traz todas, e não só a primeira página da listagem
      const [modelo] = await banco.db.select().from(movimentacoes).where(eq(movimentacoes.tenantId, empA.id)).limit(1);
      const emLote = (n: number, dataHora: Date) =>
        Array.from({ length: n }, () => ({ ...modelo, id: undefined, dataHora, observacao: null }));
      // 02:30 UTC do dia 11 ainda é dia 10 em São Paulo
      await banco.db.insert(movimentacoes).values(emLote(1500, new Date('2026-03-11T02:30:00Z')));
      const exportar = (qs: string) =>
        fetch(`${base}/api/relatorios/movimentacoes.xlsx${qs}`, {
          headers: { authorization: `Bearer ${tokenAdminA}` },
        });
      const contarLinhas = async (qs: string) =>
        extrairTextoXlsx(Buffer.from(await (await exportar(qs)).arrayBuffer())).split('<row ').length - 2;
      expect(await contarLinhas('?de=2026-03-10&ate=2026-03-10')).toBe(1500);
      expect(await contarLinhas('?de=2026-03-11&ate=2026-03-11')).toBe(0);
      expect((await exportar('')).status).toBe(400);
      expect((await exportar('?de=2026-03-11&ate=2026-03-10')).status).toBe(422);

      // Teto de linhas configurável por empresa (limite = 0 -> 422 LIMITE_LINHAS_EXPORTACAO_EXCEDIDO)
      await banco.db
        .insert(configuracoesEmpresa)
        .values({ tenantId: empA.id, limiteLinhasExportacao: 0 })
        .onConflictDoUpdate({
          target: configuracoesEmpresa.tenantId,
          set: { limiteLinhasExportacao: 0 },
        });
      const resAcimaLimite = await fetch(`${base}/api/relatorios/movimentacoes.xlsx?de=2026-01-01&ate=2099-12-31`, {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      });
      expect(resAcimaLimite.status).toBe(422);
      expect(((await resAcimaLimite.json()) as { codigo: string }).codigo).toBe('LIMITE_LINHAS_EXPORTACAO_EXCEDIDO');
    } finally {
      await app.close();
    }
  });

  it('cifra credenciais no cofre com AES-256-GCM + AAD, consome fila FOR UPDATE SKIP LOCKED e para ao suspender empresa', async () => {
    const [empA] = await banco.db
      .insert(empresas)
      .values({ codigo: 'fila-a', nome: 'Fila A', estado: 'ATIVA' })
      .returning();
    const [uAdmin] = await banco.db
      .insert(usuarios)
      .values({
        tenantId: empA.id,
        nome: 'Admin Fila',
        email: 'admin@fila.local',
        senhaHash: await hashSenha('SenhaFila12345!'),
        perfil: 'ADMIN',
      })
      .returning();

    const segredoReal = 'segredo-super-confidencial-sheets-999';
    const webhookReal = 'https://script.google.com/macros/s/AKfycbTeste/exec';

    const cfgResp = await espelhoFila.configurarIntegracao(
      {
        id: uAdmin.id,
        tenantId: empA.id,
        empresa: 'Empresa',
        sessaoId: '00000000-0000-4000-8000-000000000001',
        nome: uAdmin.nome,
        email: uAdmin.email,
        perfil: 'ADMIN',
        trocaSenhaObrigatoria: false,
        mfaAtivo: true,
        mfaPendente: false,
        reautenticadoEm: new Date(),
      },
      { webhookUrl: webhookReal, segredo: segredoReal, ativo: true },
    );

    // Resposta da API e tabela do banco NUNCA expõem segredo em claro
    expect(JSON.stringify(cfgResp)).not.toContain(segredoReal);
    expect(JSON.stringify(cfgResp)).not.toContain(webhookReal);
    const [linhaCofre] = await banco.db
      .select()
      .from(integracoesEspelho)
      .where(eq(integracoesEspelho.tenantId, empA.id));
    expect(linhaCofre.credenciaisCifradas).not.toContain(segredoReal);
    expect(linhaCofre.keyVersion).toBe(2);

    // Enfileira 2 eventos e consome o primeiro com sucesso
    await espelhoFila.enfileirar(empA.id, 'MOVIMENTACAO_REGISTRADA', { numero: 'R101' });
    await espelhoFila.enfileirar(empA.id, 'MOVIMENTACAO_REGISTRADA', { numero: 'R102' });

    const executor = vi.fn().mockResolvedValue(undefined);
    const primeiro = await espelhoFila.consumirProximoDaEmpresa(empA.id, executor);
    expect(primeiro.status).toBe('CONCLUIDO');
    expect(executor).toHaveBeenCalledTimes(1);
    expect(executor.mock.calls[0][0]).toEqual({ webhookUrl: webhookReal, segredo: segredoReal });

    // Falha no envio fica gravada, não segura transação aberta e desiste na 5ª tentativa, liberando a fila
    const itemInvalido = await espelhoFila.enfileirar(empA.id, 'MOVIMENTACAO_REGISTRADA', { numero: 'RUIM' });
    await banco.db
      .update(filaEspelhoPlanilha)
      .set({ criadoEm: new Date('2020-01-01') })
      .where(eq(filaEspelhoPlanilha.id, itemInvalido.id));
    const lerItem = async () =>
      (await banco.db.select().from(filaEspelhoPlanilha).where(eq(filaEspelhoPlanilha.id, itemInvalido.id)))[0];
    const falha = vi.fn(async () => {
      expect((await lerItem()).status).toBe('PROCESSANDO');
      throw new Error('planilha recusou contato@exemplo.local');
    });
    for (let i = 1; i <= 5; i++) {
      const r = await espelhoFila.consumirProximoDaEmpresa(empA.id, falha);
      expect(r).toEqual({ status: i < 5 ? 'PENDENTE' : 'FALHOU', itemId: itemInvalido.id });
      expect(await lerItem()).toMatchObject({ tentativas: i, ultimoErro: 'planilha recusou [EMAIL_REDIGIDO]' });
    }
    // item largado no meio do envio volta a ser consumido depois de 5 minutos
    await banco.db
      .update(filaEspelhoPlanilha)
      .set({ status: 'PROCESSANDO', processadoEm: new Date(Date.now() - 6 * 60_000) })
      .where(eq(filaEspelhoPlanilha.id, itemInvalido.id));
    expect(await espelhoFila.consumirProximoDaEmpresa(empA.id, vi.fn())).toEqual({
      status: 'CONCLUIDO',
      itemId: itemInvalido.id,
    });

    // Suspende empresa -> 2º item é pausado, executor NÃO é chamado e auditoria registra ESPELHO_PAUSADO_SUSPENSAO
    await banco.db.update(empresas).set({ estado: 'SUSPENSA' }).where(eq(empresas.id, empA.id));
    const segundo = await espelhoFila.consumirProximoDaEmpresa(empA.id, executor);
    expect(segundo.status).toBe('PAUSADO_SUSPENSAO');
    expect(executor).toHaveBeenCalledTimes(1);

    const itens = await banco.db.select().from(filaEspelhoPlanilha).where(eq(filaEspelhoPlanilha.tenantId, empA.id));
    expect(itens.map((i) => i.status).sort()).toEqual(['CONCLUIDO', 'CONCLUIDO', 'PAUSADO_SUSPENSAO']);

    const auds = await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'ESPELHO_PAUSADO_SUSPENSAO'));
    expect(auds).toHaveLength(1);
  });
});
