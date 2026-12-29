import { eq } from 'drizzle-orm';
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
import { executarComTenant } from '../../db/tenant-db.service';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { criarCenario } from '../../test-utils/cenario';
import { criarTenantDbDeTeste } from '../../test-utils/servicos';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { hashSenha } from '../auth/senha';
import { CacambasService } from '../cacambas/cacambas.service';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { ConsultaIaService } from './consulta-ia.service';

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

  it('isola empresas nos 4 dashboards e nas 3 novas consultas, aplica autorização por pergunta, teto N, mascaramento do auditor e bloqueadas visíveis com a comparação desligada', async () => {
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
          dataHora: trintaDiasAtras,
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

      // 4. Desligar a comparação não libera a caçamba já bloqueada: ela continua aparecendo no chat e nos painéis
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
      const bloqOculta = (await resBloqOculta.json()) as { resposta: string };
      expect(bloqOculta.resposta).toContain('R201');

      const resPendOculta = await fetch(`${base}/api/dashboard/pendencias-operacionais`, {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      });
      const pendOculta = (await resPendOculta.json()) as { divergenciasNf: unknown };
      expect(pendOculta.divergenciasNf).toMatchObject({ oculto: false, total: 1, itens: [{ numero: 'R201' }] });
      const resResumo = await fetch(`${base}/api/dashboard/resumo`, {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      });
      expect(await resResumo.json()).toMatchObject({ bloqueadas: 1, comparacaoPesoAtiva: false });

      await banco.db.update(cacambas).set({ bloqueada: false }).where(eq(cacambas.id, cacA.id));
      const resSemBloqueio = await fetch(`${base}/api/consulta-ia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({ pergunta: 'Quais caçambas estão bloqueadas por divergência?' }),
      });
      expect(await resSemBloqueio.json()).toMatchObject({ dados: { oculto: true, itens: [] } });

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

  it('conta parada desde a última movimentação válida, ignora edição de cadastro e coletadas, e o total não é cortado', async () => {
    const c = await criarCenario(banco.db);
    const tenantDb = criarTenantDbDeTeste(banco.db);
    const dashboard = new DashboardService(tenantDb, new MotoristaMascaraService(tenantDb));
    const diasAtras = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
    const mov = (cacambaId: number, dias: number) => ({
      tenantId: c.empresa.id,
      tipoOperacao: 'MOVIMENTACAO_INTERNA' as const,
      cacambaId,
      usuarioId: c.usuario.id,
      taraKg: '2400.00',
      dataHora: diasAtras(dias),
    });

    // r1: movida há 40 dias e editada agora; r2: movida há 40 dias e de novo há 2, mas a recente foi estornada
    // cheia: movida há 2 dias; coletada: parada há 40 dias, mas já saiu de operação
    const { r1, r2, cheia, coletada } = c.cacambas;
    const [, , recente] = await banco.db
      .insert(movimentacoes)
      .values([mov(r1.id, 40), mov(r2.id, 40), mov(r2.id, 2), mov(cheia.id, 2), mov(coletada.id, 40)])
      .returning();
    await banco.db
      .insert(movimentacoes)
      .values({ ...mov(r2.id, 1), tipoOperacao: 'ESTORNO', estornaMovimentacaoId: recente.id });

    const paradas = await dashboard.cacambasParadas(15);
    expect(paradas.itens.map((i) => i.numero).sort()).toEqual(['R001', 'R002']);
    expect(paradas.itens[0].ultimaAtualizacao).toBeInstanceOf(Date);

    const modelo = { ...r1, id: undefined, dataAtualizacao: diasAtras(30) };
    await banco.db.insert(cacambas).values(Array.from({ length: 120 }, (_, i) => ({ ...modelo, numero: `X${i + 1}` })));
    const [semMovimento] = await banco.db.select().from(cacambas).where(eq(cacambas.numero, 'X1'));
    await executarComTenant(c.empresa.id, () =>
      new CacambasService(tenantDb, new AuditoriaService(tenantDb)).atualizar(
        semMovimento.id,
        { taraPadraoKg: 2100 },
        c.usuario.id,
      ),
    );
    const muitas = await dashboard.cacambasParadas(15);
    expect(muitas).toMatchObject({ total: 122 });
    expect(muitas.itens).toHaveLength(100);

    const chat = new ConsultaIaService(tenantDb, dashboard);
    const admin = { perfil: 'ADMIN' as const, tenantId: c.empresa.id };
    expect((await chat.responder('Quais caçambas estão vazias?', admin)).resposta).toMatch(/^Há 124 .* e mais 114\.$/);
    expect((await chat.responder('Quais caçambas estão há mais tempo fora?', admin)).resposta).toContain(
      'Há 1 caçamba(s) fora do pátio, da mais antiga para a mais recente:',
    );
  });
});
