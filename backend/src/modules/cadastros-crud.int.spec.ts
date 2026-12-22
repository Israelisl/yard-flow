import type { HttpException } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from '../db/roles';
import { auditoria, empresas, usuarios } from '../db/schema';
import { executarComTenant } from '../db/tenant-db.service';
import { criarAppDeTeste } from '../test-utils/app-teste';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import { criarCenario } from '../test-utils/cenario';
import { criarMovimentacoesService, criarTenantDbDeTeste } from '../test-utils/servicos';
import { AuditoriaService } from './auditoria/auditoria.service';
import { hashSenha } from './auth/senha';
import { CacambasService } from './cacambas/cacambas.service';
import type { AtualizarCacambaDto, CriarCacambaDto } from './cacambas/dto/cacamba-mutacao.dto';
import type { AtualizarLocalDto } from './locais/dto/local-mutacao.dto';
import { LocaisService } from './locais/locais.service';
import { SubcontratadasService } from './subcontratadas/subcontratadas.service';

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
      const rTransp2 = await requisitar(base, tAdmin, 'POST', '/transportadoras', { nome: 'Transp Gama' });
      expect(rTransp2.status).toBe(201);
      const transp2 = (await rTransp2.json()) as { id: number };
      expect((await requisitar(base, tAdmin, 'POST', '/transportadoras', { nome: 'transp alfa' })).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'PATCH', `/transportadoras/${transp.id}`, {})).status).toBe(422);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/transportadoras/${transp.id}`, { nome: 'Transp Gama' })).status,
      ).toBe(409);
      const rTranspPatch = await requisitar(base, tAdmin, 'PATCH', `/transportadoras/${transp.id}`, {
        nome: 'Transp Beta',
        ativo: false,
      });
      expect(rTranspPatch.status).toBe(200);
      expect(((await rTranspPatch.json()) as { nome: string }).nome).toBe('Transp Beta');
      expect((await requisitar(base, tAdmin, 'PATCH', `/transportadoras/${transp.id}`, { ativo: true })).status).toBe(
        200,
      );
      expect((await requisitar(base, tAdmin, 'GET', `/transportadoras/${transp.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', '/transportadoras/99999')).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'PATCH', '/transportadoras/99999', { nome: 'X' })).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'DELETE', '/transportadoras/99999')).status).toBe(404);

      // 2. Unidade Externa (padrão UNIDADE_EXTERNA, alterável para SUBCONTRATADA)
      const rUnid = await requisitar(base, tAdmin, 'POST', '/subcontratadas', { nome: 'Unidade Norte' });
      expect(rUnid.status).toBe(201);
      const unid = (await rUnid.json()) as { id: number; nome: string; tipoParceiro: string };
      expect(unid.tipoParceiro).toBe('UNIDADE_EXTERNA');
      const rUnid2 = await requisitar(base, tAdmin, 'POST', '/subcontratadas', {
        nome: 'Unidade Sul',
        tipoParceiro: 'CLIENTE',
      });
      expect(rUnid2.status).toBe(201);
      const unid2 = (await rUnid2.json()) as { id: number };
      expect((await requisitar(base, tAdmin, 'POST', '/subcontratadas', { nome: 'unidade norte' })).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'PATCH', `/subcontratadas/${unid.id}`, {})).status).toBe(422);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/subcontratadas/${unid.id}`, { nome: 'Unidade Sul' })).status,
      ).toBe(409);
      const rUnidPatch = await requisitar(base, tAdmin, 'PATCH', `/subcontratadas/${unid.id}`, {
        nome: 'Unidade Norte 2',
        tipoParceiro: 'SUBCONTRATADA',
        ativo: false,
      });
      expect(rUnidPatch.status).toBe(200);
      expect(((await rUnidPatch.json()) as { tipoParceiro: string }).tipoParceiro).toBe('SUBCONTRATADA');
      expect((await requisitar(base, tAdmin, 'PATCH', `/subcontratadas/${unid.id}`, { ativo: true })).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', `/subcontratadas/${unid.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', '/subcontratadas/99999')).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'PATCH', '/subcontratadas/99999', { nome: 'X' })).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'DELETE', '/subcontratadas/99999')).status).toBe(404);

      // Sem local VAZIAS_GIRO cadastrado ainda, criar caçamba sem localId retorna 422
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R099',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transp.id,
          })
        ).status,
      ).toBe(422);

      // 3. Local
      const rLocal = await requisitar(base, tAdmin, 'POST', '/locais', {
        nome: 'Baia Vazias',
        funcao: 'VAZIAS_GIRO',
      });
      expect(rLocal.status).toBe(201);
      const local = (await rLocal.json()) as { id: number; funcao: string };
      const rLocal2 = await requisitar(base, tAdmin, 'POST', '/locais', {
        nome: 'Baia Cheias',
        funcao: 'MISTO',
      });
      expect(rLocal2.status).toBe(201);
      const local2 = (await rLocal2.json()) as { id: number };
      expect((await requisitar(base, tAdmin, 'POST', '/locais', { nome: 'baia vazias', funcao: 'MISTO' })).status).toBe(
        409,
      );
      expect((await requisitar(base, tAdmin, 'PATCH', `/locais/${local.id}`, {})).status).toBe(422);
      expect((await requisitar(base, tAdmin, 'PATCH', `/locais/${local.id}`, { nome: 'Baia Cheias' })).status).toBe(
        409,
      );
      expect(
        (
          await requisitar(base, tAdmin, 'PATCH', `/locais/${local.id}`, {
            nome: 'Baia Central',
            funcao: 'VAZIAS_GIRO',
            ativo: true,
          })
        ).status,
      ).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', `/locais/${local.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', '/locais/99999')).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'PATCH', '/locais/99999', { nome: 'X' })).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'DELETE', '/locais/99999')).status).toBe(404);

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
      const rComp2 = await requisitar(base, tAdmin, 'POST', '/compradoras', {
        nome: 'Compradora Gama',
        transportadoraId: transp2.id,
      });
      expect(rComp2.status).toBe(201);
      const comp2 = (await rComp2.json()) as { id: number };
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/compradoras', {
            nome: 'compradora alfa',
            transportadoraId: transp.id,
          })
        ).status,
      ).toBe(409);
      expect((await requisitar(base, tAdmin, 'PATCH', `/compradoras/${comp.id}`, {})).status).toBe(422);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/compradoras/${comp.id}`, { nome: 'Compradora Gama' })).status,
      ).toBe(409);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/compradoras/${comp.id}`, { transportadoraId: 99999 })).status,
      ).toBe(422);
      expect(
        (
          await requisitar(base, tAdmin, 'PATCH', `/compradoras/${comp.id}`, {
            nome: 'Compradora Beta',
            transportadoraId: transp2.id,
            ativo: true,
          })
        ).status,
      ).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', `/compradoras/${comp.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', '/compradoras/99999')).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'PATCH', '/compradoras/99999', { nome: 'X' })).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'DELETE', '/compradoras/99999')).status).toBe(404);

      // 5. Material
      expect(
        (await requisitar(base, tAdmin, 'POST', '/materiais', { nome: 'Mat X', compradoraId: 99999 })).status,
      ).toBe(422);
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/materiais', {
            nome: 'Mat Y',
            compradoraId: comp.id,
            materialNaColetaId: 99999,
          })
        ).status,
      ).toBe(422);
      const rMat = await requisitar(base, tAdmin, 'POST', '/materiais', {
        nome: 'Material A',
        compradoraId: comp.id,
        permitePoli: false,
      });
      expect(rMat.status).toBe(201);
      const mat = (await rMat.json()) as { id: number; permitePoli: boolean; materialNaColetaId: number | null };
      expect(mat.permitePoli).toBe(false);
      const rMat2 = await requisitar(base, tAdmin, 'POST', '/materiais', {
        nome: 'Material B',
        compradoraId: comp.id,
        materialNaColetaId: mat.id,
      });
      expect(rMat2.status).toBe(201);
      const mat2 = (await rMat2.json()) as { id: number };
      expect(
        (await requisitar(base, tAdmin, 'POST', '/materiais', { nome: 'material a', compradoraId: comp.id })).status,
      ).toBe(409);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, { materialNaColetaId: mat.id })).status,
      ).toBe(422);
      expect((await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, { nome: 'Material B' })).status).toBe(
        409,
      );
      expect((await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, { compradoraId: 99999 })).status).toBe(
        422,
      );
      expect((await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, {})).status).toBe(422);
      expect(
        (
          await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, {
            nome: 'Material A2',
            compradoraId: comp2.id,
            permitePoli: true,
            materialNaColetaId: mat2.id,
            ativo: true,
          })
        ).status,
      ).toBe(200);
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/materiais/${mat.id}`, { materialNaColetaId: null })).status,
      ).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', `/materiais/${mat.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', '/materiais/99999')).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'PATCH', '/materiais/99999', { nome: 'X' })).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'DELETE', '/materiais/99999')).status).toBe(404);

      // 6. Caçambas (pátio default, local explícito, unidade externa, erros de FK, conflito XOR, número duplicado)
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
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R100A',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: 99999,
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R100B',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transp.id,
            materialPadraoId: 99999,
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R100C',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transp.id,
            localId: 99999,
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await requisitar(base, tAdmin, 'POST', '/cacambas', {
            numero: 'R100D',
            tipoRecipiente: 'ROLL_ON_RETA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 2400,
            proprietarioId: transp.id,
            subcontratadaId: 99999,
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

      const rLocalFixas = await requisitar(base, tAdmin, 'POST', '/locais', {
        nome: 'Baia Fixas Teste',
        funcao: 'FIXAS',
      });
      expect(rLocalFixas.status).toBe(201);
      const localFixas = (await rLocalFixas.json()) as { id: number };

      const rCac3 = await requisitar(base, tAdmin, 'POST', '/cacambas', {
        numero: 'R103',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        perfilUso: 'SOMENTE_FIXA',
        taraPadraoKg: 2600,
        proprietarioId: transp.id,
        localId: local2.id,
      });
      expect(rCac3.status).toBe(201);
      const cac3 = (await rCac3.json()) as { id: number; local: { id: number } | null };
      expect(cac3.local?.id).toBe(local2.id);

      const rCacFixa = await requisitar(base, tAdmin, 'POST', '/cacambas', {
        numero: 'R104',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'SOMENTE_FIXA',
        taraPadraoKg: 2500,
        proprietarioId: transp2.id, // o material é de uma compradora que atende esta transportadora
        localId: localFixas.id,
        materialPadraoId: mat.id,
      });
      expect(rCacFixa.status).toBe(201);
      const cacFixa = (await rCacFixa.json()) as {
        id: number;
        statusCarga: string;
        local: { id: number } | null;
        materialAtual: { id: number } | null;
      };
      expect(cacFixa.statusCarga).toBe('EM_ENCHIMENTO');
      expect(cacFixa.local?.id).toBe(localFixas.id);
      expect(cacFixa.materialAtual?.id).toBe(mat.id);

      // Número duplicado no POST e no PATCH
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
      expect((await requisitar(base, tAdmin, 'PATCH', `/cacambas/${cac1.id}`, { numero: 'R102' })).status).toBe(409);
      expect((await requisitar(base, tAdmin, 'PATCH', `/cacambas/${cac1.id}`, { proprietarioId: 99999 })).status).toBe(
        422,
      );
      expect(
        (await requisitar(base, tAdmin, 'PATCH', `/cacambas/${cac1.id}`, { materialPadraoId: 99999 })).status,
      ).toBe(422);
      expect((await requisitar(base, tAdmin, 'PATCH', '/cacambas/99999', { numero: 'ZZZ' })).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'DELETE', '/cacambas/99999')).status).toBe(404);
      expect((await requisitar(base, tAdmin, 'GET', `/cacambas/${cac1.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'GET', '/cacambas/99999')).status).toBe(404);

      const rCacPatch = await requisitar(base, tAdmin, 'PATCH', `/cacambas/${cac1.id}`, {
        numero: 'R101A',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        perfilUso: 'SOMENTE_FIXA',
        taraPadraoKg: 2450.5,
        proprietarioId: transp2.id,
        materialPadraoId: null,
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
      expect((await requisitar(base, tAdmin, 'DELETE', `/cacambas/${cac3.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/cacambas/${cacFixa.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/materiais/${mat2.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/materiais/${mat.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/compradoras/${comp2.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/compradoras/${comp.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/locais/${localFixas.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/locais/${local2.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/locais/${local.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/subcontratadas/${unid2.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/subcontratadas/${unid.id}`)).status).toBe(200);
      expect((await requisitar(base, tAdmin, 'DELETE', `/transportadoras/${transp2.id}`)).status).toBe(200);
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

  it('cadastro segue as regras das movimentações: não contorna local, unidade externa, material nem caçamba em uso', async () => {
    const c = await criarCenario(banco.db);
    const tenantDb = criarTenantDbDeTeste(banco.db);
    const auditoriaService = new AuditoriaService(tenantDb);
    const servicoCacambas = new CacambasService(tenantDb, auditoriaService);
    const servicoLocais = new LocaisService(tenantDb, auditoriaService);
    const servicoUnidades = new SubcontratadasService(tenantDb, auditoriaService);
    const naEmpresa = <T>(fn: () => Promise<T>) => executarComTenant(c.empresa.id, fn);
    const codigo = (fn: () => Promise<unknown>) =>
      naEmpresa(fn).then(
        () => 'ACEITO',
        (e: HttpException) => (e.getResponse() as { codigo: string }).codigo,
      );
    let n = 0;
    const criar = (mudancas: Partial<CriarCacambaDto>) =>
      codigo(() =>
        servicoCacambas.criar(
          {
            numero: `N${++n}`,
            tipoRecipiente: 'POLI_ECOLOGICA',
            perfilUso: 'GIRO_SUBCONTRATADA',
            taraPadraoKg: 900,
            proprietarioId: c.transportadoras.A.id,
            ...mudancas,
          },
          c.usuario.id,
        ),
      );
    const { vazias, fixas, cheias, misto, fora } = c.locais;
    const { material1, material3, materialRollOn, materialInativo } = c.materiais;

    expect(await criar({ localId: misto.id })).toBe('ACEITO');
    expect(await criar({ localId: cheias.id })).toBe('LOCAL_INADEQUADO');
    expect(await criar({ localId: fora.id })).toBe('LOCAL_INADEQUADO');
    expect(await criar({ localId: fixas.id })).toBe('MATERIAL_OBRIGATORIO');
    expect(await criar({ localId: fixas.id, materialPadraoId: materialInativo.id })).toBe('MATERIAL_INATIVO');
    expect(await criar({ localId: fixas.id, materialPadraoId: material3.id })).toBe('MATERIAL_DE_OUTRO_PROPRIETARIO');
    expect(await criar({ localId: fixas.id, materialPadraoId: materialRollOn.id })).toBe('MATERIAL_SO_ROLL_ON');
    expect(await criar({ localId: fixas.id, materialPadraoId: material1.id })).toBe('ACEITO');
    expect(await criar({ subcontratadaId: c.subcontratadas.inativa.id })).toBe('SUBCONTRATADA_INATIVA');
    expect(await criar({ subcontratadaId: c.subcontratadas.sub1.id, perfilUso: 'SOMENTE_FIXA' })).toBe(
      'CACAMBA_SOMENTE_FIXA',
    );

    const editar = (id: number, dto: AtualizarCacambaDto) =>
      codigo(() => servicoCacambas.atualizar(id, dto, c.usuario.id));
    const { r1, cheia, naSub } = c.cacambas;
    expect(await editar(cheia.id, { proprietarioId: c.transportadoras.B.id })).toBe('CACAMBA_EM_USO');
    expect(await editar(naSub.id, { perfilUso: 'SOMENTE_FIXA' })).toBe('CACAMBA_EM_USO');
    // o formulário reenvia todos os campos: valor igual ao atual não é mudança
    expect(await editar(cheia.id, { tipoRecipiente: cheia.tipoRecipiente, taraPadraoKg: 2500 })).toBe('ACEITO');
    expect(await editar(r1.id, { tipoRecipiente: 'POLI_ECOLOGICA' })).toBe('ACEITO');

    const local = (id: number, dto: AtualizarLocalDto) => codigo(() => servicoLocais.atualizar(id, dto, c.usuario.id));
    expect(await local(vazias.id, { ativo: false })).toBe('LOCAL_EM_USO');
    expect(await local(vazias.id, { funcao: 'CHEIAS_VENDA' })).toBe('LOCAL_EM_USO');
    expect(await local(vazias.id, { funcao: 'MISTO', ativo: true })).toBe('ACEITO');
    const unidade = (id: number) => codigo(() => servicoUnidades.atualizar(id, { ativo: false }, c.usuario.id));
    expect(await unidade(c.subcontratadas.sub1.id)).toBe('UNIDADE_EXTERNA_EM_USO');
    expect(await unidade(c.subcontratadas.sub2.id)).toBe('ACEITO');

    // corrida: o local é desativado enquanto a movimentação para ele está em andamento
    const conexao = await banco.pool.connect();
    try {
      await conexao.query('BEGIN');
      await conexao.query('UPDATE locais SET ativo = false WHERE id = $1', [cheias.id]);
      const mover = codigo(() =>
        criarMovimentacoesService(banco.db).registrarMovimentacaoInterna(
          { cacambaId: cheia.id, localDestinoId: cheias.id },
          c.usuario.id,
        ),
      );
      await new Promise((r) => setTimeout(r, 300));
      await conexao.query('COMMIT');
      expect(await mover).toBe('LOCAL_INATIVO');
    } finally {
      conexao.release();
    }
  });
});
