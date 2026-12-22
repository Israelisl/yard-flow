import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../../db/roles';
import {
  auditoria,
  cacambas,
  compradoras,
  empresas,
  locais,
  materiais,
  movimentacoes,
  subcontratadas,
  transportadoras,
  usuarios,
} from '../../db/schema';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { hashSenha } from '../auth/senha';

const SENHA_RUNTIME_TESTE = 'runtime_teste_config_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_config_2026';

describe('Cadastros configuráveis, rótulos de perfil, pseudônimo de motorista e comparação de peso (integração)', () => {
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

  it('mascara motorista com pseudônimo estável para AUDITOR (inclusive em justificativa/observacao), libera via ADMIN auditado e mantém nome real para LOGISTICA', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'cfg-a', nome: 'Config A', estado: 'ATIVA' })
        .returning();

      const senha = 'SenhaSeguraCfg123!';
      const hash = await hashSenha(senha);
      const [uAdmin] = await banco.db
        .insert(usuarios)
        .values([
          { tenantId: emp.id, nome: 'Admin A', email: 'admin@cfg.local', senhaHash: hash, perfil: 'ADMIN' },
          { tenantId: emp.id, nome: 'Log A', email: 'log@cfg.local', senhaHash: hash, perfil: 'LOGISTICA' },
          { tenantId: emp.id, nome: 'Aud A', email: 'aud@cfg.local', senhaHash: hash, perfil: 'AUDITOR' },
        ])
        .returning();

      const [t] = await banco.db.insert(transportadoras).values({ tenantId: emp.id, nome: 'Transp A' }).returning();
      const [loc] = await banco.db
        .insert(locais)
        .values({ tenantId: emp.id, nome: 'Patio A', funcao: 'MISTO' })
        .returning();
      const [cac] = await banco.db
        .insert(cacambas)
        .values({
          tenantId: emp.id,
          numero: 'R010',
          tipoRecipiente: 'ROLL_ON_ECOLOGICA',
          perfilUso: 'GIRO_SUBCONTRATADA',
          taraPadraoKg: '2400.00',
          proprietarioId: t.id,
          localId: loc.id,
          statusCarga: 'VAZIA',
        })
        .returning();

      // Duas movimentações com o mesmo motorista (mencionado também em justificativa e observação)
      await banco.db.insert(movimentacoes).values([
        {
          tenantId: emp.id,
          tipoOperacao: 'MOVIMENTACAO_INTERNA',
          cacambaId: cac.id,
          usuarioId: uAdmin.id,
          taraKg: '2400.00',
          motorista: 'Carlos Pereira',
          justificativa: 'Conferido com Carlos Pereira na portaria',
          observacao: 'Motorista Carlos Pereira chegou no horário',
        },
        {
          tenantId: emp.id,
          tipoOperacao: 'MOVIMENTACAO_INTERNA',
          cacambaId: cac.id,
          usuarioId: uAdmin.id,
          taraKg: '2400.00',
          motorista: 'carlos pereira',
          observacao: 'Segundo giro de CARLOS PEREIRA',
        },
      ]);

      const tokenAdmin = await login(base, 'cfg-a', 'admin@cfg.local', senha);
      const tokenLog = await login(base, 'cfg-a', 'log@cfg.local', senha);
      const tokenAud = await login(base, 'cfg-a', 'aud@cfg.local', senha);

      // AUDITOR com opção desligada (padrão): vê pseudônimo estável e ZERO ocorrências do nome real
      const resAud1 = await fetch(`${base}/api/movimentacoes`, { headers: { authorization: `Bearer ${tokenAud}` } });
      expect(resAud1.status).toBe(200);
      const movsAud1 = (await resAud1.json()) as Array<{
        motorista: string;
        justificativa: string | null;
        observacao: string | null;
      }>;
      expect(movsAud1).toHaveLength(2);
      expect(movsAud1[0].motorista).toBe('Motorista 001');
      expect(movsAud1[1].motorista).toBe('Motorista 001');
      expect(JSON.stringify(movsAud1).toLowerCase()).not.toContain('carlos pereira');

      // LOGISTICA SEMPRE vê o nome real
      const resLog = await fetch(`${base}/api/movimentacoes`, { headers: { authorization: `Bearer ${tokenLog}` } });
      expect(resLog.status).toBe(200);
      const movsLog = (await resLog.json()) as Array<{ motorista: string }>;
      expect(movsLog.some((m) => m.motorista === 'Carlos Pereira')).toBe(true);

      // ADMIN libera nome real para AUDITOR (gera auditoria)
      const resLiberar = await fetch(`${base}/api/configuracoes`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ auditorVerMotoristaReal: true }),
      });
      expect(resLiberar.status).toBe(200);

      const resAud2 = await fetch(`${base}/api/movimentacoes`, { headers: { authorization: `Bearer ${tokenAud}` } });
      const movsAud2 = (await resAud2.json()) as Array<{ motorista: string }>;
      expect(movsAud2.some((m) => m.motorista === 'Carlos Pereira')).toBe(true);

      const auds = await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'AUDITOR_MOTORISTA_REAL_ALTERADO'));
      expect(auds).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('alterar rótulo de perfil nunca muda autorização, exige reautenticação para desligar comparação de peso e não desbloqueia caçamba já bloqueada', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'cfg-b', nome: 'Config B', estado: 'ATIVA' })
        .returning();

      const senha = 'SenhaSeguraCfg456!';
      const hash = await hashSenha(senha);
      await banco.db.insert(usuarios).values([
        { tenantId: emp.id, nome: 'Admin B', email: 'admin@cfgb.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: emp.id, nome: 'Log B', email: 'log@cfgb.local', senhaHash: hash, perfil: 'LOGISTICA' },
      ]);

      const [t] = await banco.db.insert(transportadoras).values({ tenantId: emp.id, nome: 'Transp B' }).returning();
      const [comp] = await banco.db
        .insert(compradoras)
        .values({ tenantId: emp.id, nome: 'Comp B', transportadoraId: t.id })
        .returning();
      const [mat] = await banco.db
        .insert(materiais)
        .values({ tenantId: emp.id, nome: 'Aço B', compradoraId: comp.id })
        .returning();
      const [locMisto, locFixas] = await banco.db
        .insert(locais)
        .values([
          { tenantId: emp.id, nome: 'Misto B', funcao: 'MISTO' },
          { tenantId: emp.id, nome: 'Fixas B', funcao: 'FIXAS' },
        ])
        .returning();
      const [sub1] = await banco.db
        .insert(subcontratadas)
        .values([
          { tenantId: emp.id, nome: 'Parceiro Sub', tipoParceiro: 'SUBCONTRATADA' },
          { tenantId: emp.id, nome: 'Parceiro Cliente', tipoParceiro: 'CLIENTE' },
        ])
        .returning();

      // Uma caçamba bloqueada, uma em unidade externa e uma fixa em enchimento no pátio
      const [cacBloqueada, cacEmEnchimento] = await banco.db
        .insert(cacambas)
        .values([
          {
            tenantId: emp.id,
            numero: 'R020',
            tipoRecipiente: 'ROLL_ON_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: '2400.00',
            proprietarioId: t.id,
            localId: locMisto.id,
            materialAtualId: mat.id,
            statusCarga: 'CHEIA_P_VENDA',
            bloqueada: true,
          },
          {
            tenantId: emp.id,
            numero: 'R021',
            tipoRecipiente: 'ROLL_ON_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: '2400.00',
            proprietarioId: t.id,
            subcontratadaId: sub1.id,
            materialAtualId: mat.id,
            statusCarga: 'EM_ENCHIMENTO',
            bloqueada: false,
          },
          {
            tenantId: emp.id,
            numero: 'R022',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'SOMENTE_FIXA',
            taraPadraoKg: '2400.00',
            proprietarioId: t.id,
            localId: locFixas.id,
            materialAtualId: mat.id,
            statusCarga: 'EM_ENCHIMENTO',
            bloqueada: false,
          },
        ])
        .returning();

      const tokenAdmin = await login(base, 'cfg-b', 'admin@cfgb.local', senha);
      const tokenLog = await login(base, 'cfg-b', 'log@cfgb.local', senha);

      // Filtro por tipoParceiro (D15: apenas classificação e filtro)
      const resClientes = await fetch(`${base}/api/subcontratadas?tipoParceiro=CLIENTE`, {
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resClientes.status).toBe(200);
      const listaClientes = (await resClientes.json()) as Array<{ nome: string }>;
      expect(listaClientes.map((s) => s.nome)).toEqual(['Parceiro Cliente']);

      // Renomeia rótulo de LOGISTICA para "Administrador" (cosmético) e ativa indicador de pátio interno / fixas
      expect(
        (
          await fetch(`${base}/api/configuracoes`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
            body: JSON.stringify({
              rotulosPerfis: { LOGISTICA: 'Administrador' },
              nomeRecipiente: 'Contêiner',
              prefixosCacamba: ['C', 'R'],
              toleranciaPesoPercent: 6,
              painelPatioInternoAtivo: true,
            }),
          })
        ).status,
      ).toBe(200);

      // Dashboard resumo separa emUnidadesExternas (1) de emPatioInternoFixas (1) e expõe painelPatioInternoAtivo
      const resResumo = await fetch(`${base}/api/dashboard/resumo`, {
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resResumo.status).toBe(200);
      expect(await resResumo.json()).toMatchObject({
        total: 3,
        painelPatioInternoAtivo: true,
        emUnidadesExternas: 1,
        emPatioInternoFixas: 1,
      });

      const resOndePatio = await fetch(`${base}/api/cacambas?statusCarga=EM_ENCHIMENTO&onde=PATIO`, {
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resOndePatio.status).toBe(200);
      expect(((await resOndePatio.json()) as Array<{ numero: string }>).map((c) => c.numero)).toEqual(['R022']);

      const resOndeExt = await fetch(`${base}/api/cacambas?statusCarga=EM_ENCHIMENTO&onde=UNIDADE_EXTERNA`, {
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resOndeExt.status).toBe(200);
      expect(((await resOndeExt.json()) as Array<{ numero: string }>).map((c) => c.numero)).toEqual(['R021']);

      const resOndeInvalido = await fetch(`${base}/api/cacambas?onde=INVALIDO`, {
        headers: { authorization: `Bearer ${tokenAdmin}` },
      });
      expect(resOndeInvalido.status).toBe(400);

      const [audCfg] = await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'CONFIGURACAO_ATUALIZADA'));
      expect(audCfg.estadoAnterior).toMatchObject({ painelPatioInternoAtivo: false });
      expect(audCfg.estadoNovo).toMatchObject({ painelPatioInternoAtivo: true });

      // LOGISTICA continua barrada em correcao-nf (403) e em configuracoes (403)
      const resLogCorrecao = await fetch(`${base}/api/movimentacoes/correcao-nf`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenLog}` },
        body: JSON.stringify({ cacambaId: cacBloqueada.id, pesoNfKg: 10000 }),
      });
      expect(resLogCorrecao.status).toBe(403);

      const resLogCfg = await fetch(`${base}/api/configuracoes`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenLog}` },
        body: JSON.stringify({ nomeRecipiente: 'Invasao' }),
      });
      expect(resLogCfg.status).toBe(403);

      // Desligar comparação de peso SEM reautenticação falha com 403
      const resSemReauth = await fetch(`${base}/api/configuracoes/comparacao-peso`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ ativa: false, motivo: 'Balança em calibração anual' }),
      });
      expect(resSemReauth.status).toBe(403);
      expect(((await resSemReauth.json()) as { codigo: string }).codigo).toBe('REAUTENTICACAO_OBRIGATORIA');

      // Reautentica e desliga comparação de peso -> 200 + auditoria + caçamba já bloqueada continua bloqueada
      expect(
        (
          await fetch(`${base}/api/auth/reautenticar`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
            body: JSON.stringify({ senha }),
          })
        ).status,
      ).toBe(200);

      const resDesligar = await fetch(`${base}/api/configuracoes/comparacao-peso`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({ ativa: false, motivo: 'Balança em calibração anual' }),
      });
      expect(resDesligar.status).toBe(200);

      // Caçamba já bloqueada NÃO foi desbloqueada (D16)
      const [cacApos] = await banco.db.select().from(cacambas).where(eq(cacambas.id, cacBloqueada.id));
      expect(cacApos.bloqueada).toBe(true);

      // Auditoria registrou quem, motivo, estado anterior e novo
      const [audComp] = await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'COMPARACAO_PESO_ALTERADA'));
      expect(audComp.motivo).toBe('Balança em calibração anual');
      expect(audComp.estadoAnterior).toEqual({ comparacaoPesoAtiva: true });
      expect(audComp.estadoNovo).toEqual({ comparacaoPesoAtiva: false });

      // Novo retorno com grande divergência NÃO bloqueia quando comparação está desligada
      const resRetorno = await fetch(`${base}/api/movimentacoes/retorno-cheia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
        body: JSON.stringify({
          cacambaId: cacEmEnchimento.id,
          pesoBrutoKg: 12400,
          numeroNf: 'NF-500',
          pesoNfKg: 5000, // 50% de divergência!
          localDestinoId: locMisto.id,
        }),
      });
      expect(resRetorno.status).toBe(201);
      const [cacEnchApos] = await banco.db.select().from(cacambas).where(eq(cacambas.id, cacEmEnchimento.id));
      expect(cacEnchApos.bloqueada).toBe(false);
    } finally {
      await app.close();
    }
  });
});
