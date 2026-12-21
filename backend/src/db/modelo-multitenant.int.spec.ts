import { UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cacambas,
  compradoras,
  empresas,
  locais,
  materiais,
  movimentacoes,
  programacoesColeta,
  subcontratadas,
  transportadoras,
  usuarios,
} from './schema';
import { hashSenha } from '../modules/auth/senha';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import { criarMovimentacoesService } from '../test-utils/servicos';

describe('Modelo multi-tenant: unicidades por empresa, FKs compostas e estorno JSONB (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
  });

  beforeEach(async () => {
    await banco.limpar();
  });

  afterAll(async () => {
    await banco?.encerrar();
  });

  async function criarDuasEmpresas() {
    const [empA, empB] = await banco.db
      .insert(empresas)
      .values([
        { codigo: 'emp-a', nome: 'Empresa A', estado: 'ATIVA' },
        { codigo: 'emp-b', nome: 'Empresa B', estado: 'ATIVA' },
      ])
      .returning();

    const senhaHash = await hashSenha('SenhaSegura123!');
    const [userA, userB] = await banco.db
      .insert(usuarios)
      .values([
        { tenantId: empA.id, nome: 'Admin A', email: 'admin@emp.local', senhaHash, perfil: 'ADMIN' },
        { tenantId: empB.id, nome: 'Admin B', email: 'admin@emp.local', senhaHash, perfil: 'ADMIN' },
      ])
      .returning();

    const [tA, tB] = await banco.db
      .insert(transportadoras)
      .values([
        { tenantId: empA.id, nome: 'Transp Alfa' },
        { tenantId: empB.id, nome: 'Transp Alfa' },
      ])
      .returning();

    const [compA, compB] = await banco.db
      .insert(compradoras)
      .values([
        { tenantId: empA.id, nome: 'Compradora Alfa', transportadoraId: tA.id },
        { tenantId: empB.id, nome: 'Compradora Alfa', transportadoraId: tB.id },
      ])
      .returning();

    const [matA, matB] = await banco.db
      .insert(materiais)
      .values([
        { tenantId: empA.id, nome: 'Alumínio', compradoraId: compA.id },
        { tenantId: empB.id, nome: 'Aluminio', compradoraId: compB.id },
      ])
      .returning();

    const [locA1, locA2, locB] = await banco.db
      .insert(locais)
      .values([
        { tenantId: empA.id, nome: 'Pátio Principal', funcao: 'VAZIAS_GIRO' },
        { tenantId: empA.id, nome: 'Pátio Misto', funcao: 'MISTO' },
        { tenantId: empB.id, nome: 'Patio Principal', funcao: 'VAZIAS_GIRO' },
      ])
      .returning();

    const [subA, subB] = await banco.db
      .insert(subcontratadas)
      .values([
        { tenantId: empA.id, nome: 'Unidade 1' },
        { tenantId: empB.id, nome: 'Unidade 1' },
      ])
      .returning();

    const [cacA, cacB] = await banco.db
      .insert(cacambas)
      .values([
        {
          tenantId: empA.id,
          numero: 'R001',
          tipoRecipiente: 'ROLL_ON_ECOLOGICA',
          perfilUso: 'GIRO_SUBCONTRATADA',
          taraPadraoKg: '2400.00',
          proprietarioId: tA.id,
          localId: locA1.id,
          statusCarga: 'VAZIA',
        },
        {
          tenantId: empB.id,
          numero: 'R001',
          tipoRecipiente: 'ROLL_ON_ECOLOGICA',
          perfilUso: 'GIRO_SUBCONTRATADA',
          taraPadraoKg: '2400.00',
          proprietarioId: tB.id,
          localId: locB.id,
          statusCarga: 'VAZIA',
        },
      ])
      .returning();

    return { empA, empB, userA, userB, tA, tB, compA, compB, matA, matB, locA1, locA2, locB, subA, subB, cacA, cacB };
  }

  it('permite nomes (incluindo variação de acento via chave_nome) e números de caçamba iguais entre empresas diferentes, mas recusa na mesma empresa', async () => {
    const d = await criarDuasEmpresas();
    expect(d.tA.nome).toBe(d.tB.nome);
    expect(d.cacA.numero).toBe(d.cacB.numero);

    await expect(
      banco.db.insert(locais).values({ tenantId: d.empA.id, nome: '  PATIO PRINCIPAL  ', funcao: 'MISTO' }),
    ).rejects.toMatchObject({ cause: { code: '23505' } });

    await expect(
      banco.db.insert(cacambas).values({
        tenantId: d.empA.id,
        numero: 'R001',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        taraPadraoKg: '2300.00',
        proprietarioId: d.tA.id,
        localId: d.locA1.id,
        statusCarga: 'VAZIA',
      }),
    ).rejects.toMatchObject({ cause: { code: '23505' } });
  });

  it('FKs compostas recusam referências cruzadas entre empresas em todas as relações de negócio', async () => {
    const d = await criarDuasEmpresas();

    // Compradora da A apontando para transportadora da B
    await expect(
      banco.db.insert(compradoras).values({ tenantId: d.empA.id, nome: 'Cruzada', transportadoraId: d.tB.id }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });

    // Material da A apontando para compradora da B
    await expect(
      banco.db.insert(materiais).values({ tenantId: d.empA.id, nome: 'Cruzado', compradoraId: d.compB.id }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });

    // Caçamba da A apontando para local da B
    await expect(
      banco.db.insert(cacambas).values({
        tenantId: d.empA.id,
        numero: 'R999',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        taraPadraoKg: '2300.00',
        proprietarioId: d.tA.id,
        localId: d.locB.id,
        statusCarga: 'VAZIA',
      }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });

    // Movimentação da A apontando para caçamba da B
    await expect(
      banco.db.insert(movimentacoes).values({
        tenantId: d.empA.id,
        tipoOperacao: 'MOVIMENTACAO_INTERNA',
        cacambaId: d.cacB.id,
        usuarioId: d.userA.id,
        taraKg: '2400.00',
      }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });

    // Programação da A apontando para compradora da B
    await expect(
      banco.db.insert(programacoesColeta).values({
        tenantId: d.empA.id,
        dataPrevista: '2026-12-25',
        cacambaId: d.cacA.id,
        compradoraId: d.compB.id,
        criadoPorId: d.userA.id,
      }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });
  });

  it('estorno valida pertencimento ao tenant dos IDs dentro do JSONB estado_anterior_cacamba', async () => {
    const d = await criarDuasEmpresas();
    const service = criarMovimentacoesService(banco.db);

    const { movimentacao } = await service.registrarMovimentacaoInterna(
      { cacambaId: d.cacA.id, localDestinoId: d.locA2.id },
      d.userA.id,
    );

    // Simula JSONB adulterado apontando localId da empresa B
    await banco.db
      .update(movimentacoes)
      .set({
        estadoAnteriorCacamba: {
          localId: d.locB.id,
          subcontratadaId: null,
          statusCarga: 'VAZIA',
          materialAtualId: null,
          bloqueada: false,
        },
      })
      .where(eq(movimentacoes.id, movimentacao.id));

    await expect(
      service.estornarMovimentacao(movimentacao.id, { justificativa: 'Teste de integridade' }, d.userA.id),
    ).rejects.toThrow(UnprocessableEntityException);

    // Simula JSONB adulterado apontando subcontratadaId da empresa B
    await banco.db
      .update(movimentacoes)
      .set({
        estadoAnteriorCacamba: {
          localId: null,
          subcontratadaId: d.subB.id,
          statusCarga: 'EM_ENCHIMENTO',
          materialAtualId: d.matA.id,
          bloqueada: false,
        },
      })
      .where(eq(movimentacoes.id, movimentacao.id));

    await expect(
      service.estornarMovimentacao(movimentacao.id, { justificativa: 'Teste de integridade' }, d.userA.id),
    ).rejects.toThrow(UnprocessableEntityException);

    // Simula JSONB adulterado apontando materialAtualId da empresa B
    await banco.db
      .update(movimentacoes)
      .set({
        estadoAnteriorCacamba: {
          localId: d.locA1.id,
          subcontratadaId: null,
          statusCarga: 'VAZIA',
          materialAtualId: d.matB.id,
          bloqueada: false,
        },
      })
      .where(eq(movimentacoes.id, movimentacao.id));

    await expect(
      service.estornarMovimentacao(movimentacao.id, { justificativa: 'Teste de integridade' }, d.userA.id),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
