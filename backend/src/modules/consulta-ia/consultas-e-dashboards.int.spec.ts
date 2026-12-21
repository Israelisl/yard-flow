import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import {
  cacambas,
  compradoras,
  configuracoesEmpresa,
  empresas,
  locais,
  materiais,
  movimentacoes,
  programacoesColeta,
  transportadoras,
  usuarios,
} from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { hashSenha } from '../auth/senha';

const SENHA_RUNTIME_TESTE = 'runtime_teste_dash_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_dash_2026';

describe('Consultas prontas (9) e dashboards (4): isolamento, autorização, teto N, mascaramento e divergência oculta', () => {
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

  async function login(base: string, codigoEmpresa: string, email: string, senha: string): Promise<string> {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigoEmpresa, email, senha }),
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { accessToken: string }).accessToken;
  }

  it('isola empresas nos 4 dashboards e nas 3 novas consultas, aplica autorização por pergunta, teto N, mascaramento do auditor e ocultação de divergência', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'dash-a', nome: 'Dash A', estado: 'ATIVA' },
          { codigo: 'dash-b', nome: 'Dash B', estado: 'ATIVA' },
        ])
        .returning();

      const senha = 'SenhaDash123456!';
      const hash = await hashSenha(senha);
      const [uAdminA, , , uAdminB] = await banco.db
        .insert(usuarios)
        .values([
          { tenantId: empA.id, nome: 'Admin A', email: 'admin@da.local', senhaHash: hash, perfil: 'ADMIN' },
          { tenantId: empA.id, nome: 'Log A', email: 'log@da.local', senhaHash: hash, perfil: 'LOGISTICA' },
          { tenantId: empA.id, nome: 'Aud A', email: 'aud@da.local', senhaHash: hash, perfil: 'AUDITOR' },
          { tenantId: empB.id, nome: 'Admin B', email: 'admin@db.local', senhaHash: hash, perfil: 'ADMIN' },
        ])
        .returning();

      const [tA, tB] = await banco.db
        .insert(transportadoras)
        .values([
          { tenantId: empA.id, nome: 'Transp A' },
          { tenantId: empB.id, nome: 'Transp B' },
        ])
        .returning();
      const [compA, compB] = await banco.db
        .insert(compradoras)
        .values([
          { tenantId: empA.id, nome: 'Comp A', transportadoraId: tA.id },
          { tenantId: empB.id, nome: 'Comp B', transportadoraId: tB.id },
        ])
        .returning();
      const [matA, matB] = await banco.db
        .insert(materiais)
        .values([
          { tenantId: empA.id, nome: 'Mat A', compradoraId: compA.id },
          { tenantId: empB.id, nome: 'Mat B', compradoraId: compB.id },
        ])
        .returning();
      const [locA, locB] = await banco.db
        .insert(locais)
        .values([
          { tenantId: empA.id, nome: 'Patio A', funcao: 'MISTO' },
          { tenantId: empB.id, nome: 'Patio B', funcao: 'MISTO' },
        ])
        .returning();

      const trintaDiasAtras = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const [cacA, cacB] = await banco.db
        .insert(cacambas)
        .values([
          {
            tenantId: empA.id,
            numero: 'R201',
            tipoRecipiente: 'ROLL_ON_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: '2400.00',
            proprietarioId: tA.id,
            localId: locA.id,
            materialAtualId: matA.id,
            statusCarga: 'CHEIA_P_VENDA',
            bloqueada: true,
            dataAtualizacao: trintaDiasAtras,
          },
          {
            tenantId: empB.id,
            numero: 'R999',
            tipoRecipiente: 'ROLL_ON_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: '2400.00',
            proprietarioId: tB.id,
            localId: locB.id,
            materialAtualId: matB.id,
            statusCarga: 'CHEIA_P_VENDA',
            bloqueada: true,
            dataAtualizacao: trintaDiasAtras,
          },
        ])
        .returning();

      await banco.db.insert(programacoesColeta).values([
        {
          tenantId: empA.id,
          dataPrevista: '2026-12-30',
          cacambaId: cacA.id,
          compradoraId: compA.id,
          criadoPorId: uAdminA.id,
        },
        {
          tenantId: empB.id,
          dataPrevista: '2026-12-30',
          cacambaId: cacB.id,
          compradoraId: compB.id,
          criadoPorId: uAdminB.id,
        },
      ]);

      await banco.db.insert(movimentacoes).values([
        {
          tenantId: empA.id,
          tipoOperacao: 'VENDA_COLETA',
          cacambaId: cacA.id,
          usuarioId: uAdminA.id,
          taraKg: '2400.00',
          pesoBrutoKg: '12400.00',
          pesoLiquidoKg: '10000.00',
          numeroNf: null,
          motorista: 'Paulo Mendes',
          observacao: 'Coleta feita por Paulo Mendes sem NF',
        },
        {
          tenantId: empB.id,
          tipoOperacao: 'VENDA_COLETA',
          cacambaId: cacB.id,
          usuarioId: uAdminB.id,
          taraKg: '2400.00',
          pesoBrutoKg: '12400.00',
          pesoLiquidoKg: '10000.00',
          numeroNf: null,
          motorista: 'Motorista Empresa B',
        },
      ]);

      const tokenAdminA = await login(base, 'dash-a', 'admin@da.local', senha);
      const tokenLogA = await login(base, 'dash-a', 'log@da.local', senha);
      const tokenAudA = await login(base, 'dash-a', 'aud@da.local', senha);

      // 1. Catálogo e autorização por pergunta: LOGISTICA não acessa CACAMBAS_BLOQUEADAS (403)
      const resCatLog = await fetch(`${base}/api/consulta-ia/catalogo`, {
        headers: { authorization: `Bearer ${tokenLogA}` },
      });
      const catLog = (await resCatLog.json()) as Array<{ id: string }>;
      expect(catLog.some((c) => c.id === 'CACAMBAS_BLOQUEADAS')).toBe(false);

      const resLogBloq = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenLogA}` },
        body: JSON.stringify({ pergunta: 'Quais caçambas estão bloqueadas por divergência?' }),
      });
      expect(resLogBloq.status).toBe(403);
      expect(((await resLogBloq.json()) as { codigo: string }).codigo).toBe('CONSULTA_NAO_AUTORIZADA');

      // 2. Teto no parâmetro N (tanto no chat quanto no dashboard /paradas) -> 422
      const resTetoChat = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ pergunta: 'Quais caçambas estão paradas há mais de 999 dias?' }),
      });
      expect(resTetoChat.status).toBe(422);
      expect(((await resTetoChat.json()) as { codigo: string }).codigo).toBe('DIAS_PARADA_ACIMA_TETO');

      const resParadasA = await fetch(`${base}/api/dashboard/paradas?dias=15`, {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      });
      expect(resParadasA.status).toBe(200);
      const paradasA = (await resParadasA.json()) as { total: number; itens: Array<{ numero: string }> };
      expect(paradasA.itens.map((i) => i.numero)).toEqual(['R201']);

      // 3. Chat COLETAS_PROGRAMADAS e COLETADAS_SEM_NF_VENDA isolam empresas e mascaram motorista para AUDITOR
      const resProgAud = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAudA}` },
        body: JSON.stringify({ pergunta: 'Quais coletas estão programadas?' }),
      });
      expect(resProgAud.status).toBe(200);
      const progTexto = JSON.stringify(await resProgAud.json());
      expect(progTexto).toContain('R201');
      expect(progTexto).not.toContain('R999');

      const resSemNfAud = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAudA}` },
        body: JSON.stringify({ pergunta: 'Quais caçambas coletadas estão sem NF de venda?' }),
      });
      expect(resSemNfAud.status).toBe(200);
      const semNfAudTxt = JSON.stringify(await resSemNfAud.json());
      expect(semNfAudTxt).toContain('Motorista 001');
      expect(semNfAudTxt).not.toContain('Paulo Mendes');
      expect(semNfAudTxt).not.toContain('Motorista Empresa B');

      // LOGISTICA vê nome real no dashboard de pendências operacionais
      const resPendLog = await fetch(`${base}/api/dashboard/pendencias-operacionais`, {
        headers: { authorization: `Bearer ${tokenLogA}` },
      });
      expect(resPendLog.status).toBe(200);
      const pendLogTxt = JSON.stringify(await resPendLog.json());
      expect(pendLogTxt).toContain('Paulo Mendes');
      expect(pendLogTxt).not.toContain('R999');

      // 4. Com comparação de peso desligada na empresa A, divergência de NF fica oculta no chat e no dashboard
      await banco.db
        .insert(configuracoesEmpresa)
        .values({ tenantId: empA.id, comparacaoPesoAtiva: false })
        .onConflictDoUpdate({
          target: configuracoesEmpresa.tenantId,
          set: { comparacaoPesoAtiva: false },
        });

      const resBloqOculta = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ pergunta: 'Quais caçambas estão bloqueadas por divergência?' }),
      });
      expect(resBloqOculta.status).toBe(200);
      const bloqOculta = (await resBloqOculta.json()) as { dados: { oculto: boolean; itens: unknown[] } };
      expect(bloqOculta.dados.oculto).toBe(true);
      expect(bloqOculta.dados.itens).toEqual([]);

      const resPendOculta = await fetch(`${base}/api/dashboard/pendencias-operacionais`, {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      });
      const pendOculta = (await resPendOculta.json()) as { divergenciasNf: { oculto: boolean; itens: unknown[] } };
      expect(pendOculta.divergenciasNf.oculto).toBe(true);
      expect(pendOculta.divergenciasNf.itens).toEqual([]);

      // 5. Pergunta não reconhecida retorna NAO_ENTENDI listando perguntas disponíveis
      const resNaoEntendi = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ pergunta: 'Qual a previsão do tempo amanhã?' }),
      });
      expect(resNaoEntendi.status).toBe(200);
      const corpoNaoEntendi = (await resNaoEntendi.json()) as { ferramenta: string; resposta: string };
      expect(corpoNaoEntendi.ferramenta).toBe('NAO_ENTENDI');
      expect(corpoNaoEntendi.resposta).toContain('Perguntas disponíveis');
    } finally {
      await app.close();
    }
  });
});
