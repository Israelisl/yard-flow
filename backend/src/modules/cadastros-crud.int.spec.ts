import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../db/roles';
import { auditoria, empresas, usuarios } from '../db/schema';
import { criarAppDeTeste } from '../test-utils/app-teste';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import { hashSenha } from './auth/senha';

const SENHA_RUNTIME_TESTE = 'runtime_teste_crud_2026';
const SENHA_MANUTENCAO_TESTE = 'manutencao_teste_crud_2026';

describe('CRUD ADMIN de cadastros e caçambas com auditoria e isolamento (integração)', () => {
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

  async function requisitar(
    base: string,
    token: string,
    metodo: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    caminho: string,
    corpo?: unknown,
  ) {
    return fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: {
        authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  }

  it('executa POST, PATCH e DELETE nos 6 cadastros com padrão UNIDADE_EXTERNA, validações e auditoria', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [emp] = await banco.db
        .insert(empresas)
        .values({ codigo: 'crud-a', nome: 'Empresa Crud A', estado: 'ATIVA' })
        .returning();

      const senha = 'SenhaSeguraCrud123!';
      const hash = await hashSenha(senha);
      await banco.db.insert(usuarios).values([
        { tenantId: emp.id, nome: 'Admin A', email: 'admin@crud.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: emp.id, nome: 'Controle A', email: 'controle@crud.local', senhaHash: hash, perfil: 'CONTROLE' },
        { tenantId: emp.id, nome: 'Logistica A', email: 'logistica@crud.local', senhaHash: hash, perfil: 'LOGISTICA' },
        { tenantId: emp.id, nome: 'Auditor A', email: 'auditor@crud.local', senhaHash: hash, perfil: 'AUDITOR' },
      ]);

      const tAdmin = await login(base, 'crud-a', 'admin@crud.local', senha);
      const tControle = await login(base, 'crud-a', 'controle@crud.local', senha);
      const tLogistica = await login(base, 'crud-a', 'logistica@crud.local', senha);
      const tAuditor = await login(base, 'crud-a', 'auditor@crud.local', senha);

      // Perfis não ADMIN recebem 403
      for (const token of [tControle, tLogistica, tAuditor]) {
        expect((await requisitar(base, token, 'POST', '/transportadoras', { nome: 'Bloqueada' })).status).toBe(403);
        expect((await requisitar(base, token, 'POST', '/subcontratadas', { nome: 'Bloqueada' })).status).toBe(403);
        expect((await requisitar(base, token, 'POST', '/locais', { nome: 'Bloqueado', funcao: 'MISTO' })).status).toBe(
          403,
        );
      }

      // 1. Transportadora
      const rTransp = await requisitar(base, tAdmin, 'POST', '/transportadoras', { nome: '  Transp  Alfa  ' });
      expect(rTransp.status).toBe(201);
      const transp = (await rTransp.json()) as { id: number; nome: string; ativo: boolean };
      expect(transp.nome).toBe('Transp Alfa');
      expect((await requisitar(base, tAdmin, 'POST', '/transportadoras', { nome: 'transp alfa' })).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'PATCH', `/transportadoras/${transp.id}`, {})).status).toBe(422);
      const rTranspPatch = await requisitar(base, tAdmin, 'PATCH', `/transportadoras/${transp.id}`, {
        nome: 'Transp Beta',
      });
      expect(rTranspPatch.status).toBe(200);
      expect(((await rTranspPatch.json()) as { nome: string }).nome).toBe('Transp Beta');

      // 2. Unidade Externa (padrão UNIDADE_EXTERNA, alterável para SUBCONTRATADA)
      const rUnid = await requisitar(base, tAdmin, 'POST', '/subcontratadas', { nome: 'Unidade Norte' });
      expect(rUnid.status).toBe(201);
      const unid = (await rUnid.json()) as { id: number; nome: string; tipoParceiro: string };
      expect(unid.tipoParceiro).toBe('UNIDADE_EXTERNA');
      expect((await requisitar(base, tAdmin, 'POST', '/subcontratadas', { nome: 'unidade norte' })).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'PATCH', `/subcontratadas/${unid.id}`, {})).status).toBe(422);
      const rUnidPatch = await requisitar(base, tAdmin, 'PATCH', `/subcontratadas/${unid.id}`, {
        nome: 'Unidade Norte 2',
        tipoParceiro: 'SUBCONTRATADA',
      });
      expect(rUnidPatch.status).toBe(200);
      expect(((await rUnidPatch.json()) as { tipoParceiro: string }).tipoParceiro).toBe('SUBCONTRATADA');

      // 3. Local
      const rLocal = await requisitar(base, tAdmin, 'POST', '/locais', {
        nome: 'Baia Vazias',
        funcao: 'VAZIAS_GIRO',
      });
      expect(rLocal.status).toBe(201);
      const local = (await rLocal.json()) as { id: number; funcao: string };
      expect((await requisitar(base, tAdmin, 'POST', '/locais', { nome: 'baia vazias', funcao: 'MISTO' })).status).toBe(
        409,
      );
      expect((await requisitar(base, tAdmin, 'PATCH', `/locais/${local.id}`, {})).status).toBe(422);
      expect((await requisitar(base, tAdmin, 'PATCH', `/locais/${local.id}`, { nome: 'Baia Central' })).status).toBe(
        200,
      );

      // 4. Compradora
      expect(
        (await requisitar(base, tAdmin, 'POST', '/compradoras', { nome: 'Comp X', transportadoraId: 99999 })).status,
      ).toBe(422);
      const rComp = await requisitar(base, tAdmin, 'POST', '/compradoras', {
        nome: 'Compradora Alfa',
        transportadoraId: transp.id,
      });
      expect(rComp.status).toBe(201);
      const comp = (await rComp.json()) as { id: number };
      expect((await requisitar(base, tAdmin, 'PATCH', `/compradoras/${comp.id}`, {})).status).toBe(422);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/compradoras/${comp.id}`, { nome: 'Compradora Beta' })).status,
      ).toBe(200);

      // 5. Material
      expect(
        (await requisitar(base, tAdmin, 'POST', '/materiais', { nome: 'Mat X', compradoraId: 99999 })).status,
      ).toBe(422);
      const rMat = await requisitar(base, tAdmin, 'POST', '/materiais', {
        nome: 'Material A',
        compradoraId: comp.id,
        permitePoli: false,
      });
      expect(rMat.status).toBe(201);
      const mat = (await rMat.json()) as { id: number; permitePoli: boolean; materialNaColetaId: number | null };
      expect(mat.permitePoli).toBe(false);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, { materialNaColetaId: mat.id })).status,
      ).toBe(422);
      expect((await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, {})).status).toBe(422);
      expect((await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, { permitePoli: true })).status).toBe(200);

      // 6. Caçambas (pátio default, unidade externa, conflito XOR, número duplicado)
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R100',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transp.id,
            localId: local.id,
            subcontratadaId: unid.id,
          })
        ).status,
      ).toBe(422);

      const rCac1 = await requisitar(base, tAdmin, 'POST', '/cacambas', {
        numero: 'R101',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        taraPadraoKg: 2400,
        proprietarioId: transp.id,
        materialPadraoId: mat.id,
      });
      expect(rCac1.status).toBe(201);
      const cac1 = (await rCac1.json()) as { id: number; statusCarga: string; local: { id: number } | null };
      expect(cac1.statusCarga).toBe('VAZIA');
      expect(cac1.local?.id).toBe(local.id);

      const rCac2 = await requisitar(base, tAdmin, 'POST', '/cacambas', {
        numero: 'R102',
        tipoRecipiente: 'POLI_CONVENCIONAL',
        perfilUso: 'GIRO_SUBCONTRATADA',
        taraPadraoKg: 950,
        proprietarioId: transp.id,
        subcontratadaId: unid.id,
      });
      expect(rCac2.status).toBe(201);
      const cac2 = (await rCac2.json()) as { id: number; statusCarga: string; subcontratada: { id: number } | null };
      expect(cac2.statusCarga).toBe('EM_ENCHIMENTO');
      expect(cac2.subcontratada?.id).toBe(unid.id);

      // Número duplicado
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R101',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transp.id,
          })
        ).status,
      ).toBe(409);

      expect((await requisitar(base, tAdmin, 'PATCH', `/cacambas/${cac1.id}`, {})).status).toBe(422);
      const rCacPatch = await requisitar(base, tAdmin, 'PATCH', `/cacambas/${cac1.id}`, {
        numero: 'R101A',
        taraPadraoKg: 2450.5,
      });
      expect(rCacPatch.status).toBe(200);
      expect(((await rCacPatch.json()) as { taraPadraoKg: string }).taraPadraoKg).toBe('2450.50');

      // Exclusão com vínculo retorna 409 REGISTRO_EM_USO
      const rDelTranspUso = await requisitar(base, tAdmin, 'DELETE', `/transportadoras/${transp.id}`);
      expect(rDelTranspUso.status).toBe(409);
      const rDelUnidUso = await requisitar(base, tAdmin, 'DELETE', `/subcontratadas/${unid.id}`);
      expect(rDelUnidUso.status).toBe(409);
      expect((await requisitar(base, tAdmin, 'DELETE', `/locais/${local.id}`)).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'DELETE', `/materiais/${mat.id}`)).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'DELETE', `/compradoras/${comp.id}`)).status).toBe(409);

      // Limpeza na ordem inversa das FKs
      expect((await requisitar(base, tAdmin, 'DELETE', `/cacambas/${cac1.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/cacambas/${cac2.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/materiais/${mat.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/compradoras/${comp.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/locais/${local.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/subcontratadas/${unid.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/transportadoras/${transp.id}`)).status).toBe(200);

      // Registros de auditoria gravados
      const logs = await banco.db.select({ acao: auditoria.acao }).from(auditoria);
      const acoes = new Set(logs.map((l) => l.acao));
      expect(acoes.has('UNIDADE_EXTERNA_CRIADA')).toBe(true);
      expect(acoes.has('UNIDADE_EXTERNA_ATUALIZADA')).toBe(true);
      expect(acoes.has('UNIDADE_EXTERNA_EXCLUIDA')).toBe(true);
      expect(acoes.has('CACAMBA_CRIADA')).toBe(true);
      expect(acoes.has('CACAMBA_ATUALIZADA')).toBe(true);
      expect(acoes.has('CACAMBA_EXCLUIDA')).toBe(true);
      expect(acoes.has('TRANSPORTADORA_CRIADA')).toBe(true);
      expect(acoes.has('COMPRADORA_CRIADA')).toBe(true);
      expect(acoes.has('MATERIAL_CRIADO')).toBe(true);
      expect(acoes.has('LOCAL_CRIADO')).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('isola cadastros entre empresas (404 ao editar/excluir de outro tenant e 422 ao vincular FK alheia)', async () => {
    const { app, base } = await criarAppDeTeste(urlRuntime);
    try {
      const [empA, empB] = await banco.db
        .insert(empresas)
        .values([
          { codigo: 'iso-a', nome: 'Iso A', estado: 'ATIVA' },
          { codigo: 'iso-b', nome: 'Iso B', estado: 'ATIVA' },
        ])
        .returning();

      const senha = 'SenhaSeguraIso123!';
      const hash = await hashSenha(senha);
      await banco.db.insert(usuarios).values([
        { tenantId: empA.id, nome: 'Admin A', email: 'a@iso.local', senhaHash: hash, perfil: 'ADMIN' },
        { tenantId: empB.id, nome: 'Admin B', email: 'b@iso.local', senhaHash: hash, perfil: 'ADMIN' },
      ]);

      const tA = await login(base, 'iso-a', 'a@iso.local', senha);
      const tB = await login(base, 'iso-b', 'b@iso.local', senha);

      const transpA = (await (await requisitar(base, tA, 'POST', '/transportadoras', { nome: 'Transp A' })).json()) as {
        id: number;
      };
      const unidA = (await (await requisitar(base, tA, 'POST', '/subcontratadas', { nome: 'Unidade A' })).json()) as {
        id: number;
      };

      // Empresa B não edita nem exclui registros de A
      expect((await requisitar(base, tB, 'PATCH', `/transportadoras/${transpA.id}`, { nome: 'Hijack' })).status).toBe(
        404,
      );
      expect((await requisitar(base, tB, 'DELETE', `/transportadoras/${transpA.id}`)).status).toBe(404);
      expect((await requisitar(base, tB, 'PATCH', `/subcontratadas/${unidA.id}`, { nome: 'Hijack' })).status).toBe(404);
      expect((await requisitar(base, tB, 'DELETE', `/subcontratadas/${unidA.id}`)).status).toBe(404);

      // Empresa B não pode vincular FK de A
      expect(
        (await requisitar(base, tB, 'POST', '/compradoras', { nome: 'Comp B', transportadoraId: transpA.id })).status,
      ).toBe(422);
      expect(
        (
          await requisitar(base, tB, 'POST', '/cacambas', {
            numero: 'R999',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transpA.id,
          })
        ).status,
      ).toBe(422);
    } finally {
      await app.close();
    }
  });
});
