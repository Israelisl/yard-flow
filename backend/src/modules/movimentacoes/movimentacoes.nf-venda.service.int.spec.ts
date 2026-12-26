import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditoria, cacambas, movimentacoes, usuarios } from '../../db/schema';
import { hashSenha } from '../auth/senha';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { MovimentacoesService } from './movimentacoes.service';

const UUID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

async function esperarErro(
  promessa: Promise<unknown>,
  classe: new (...args: never[]) => HttpException,
  codigo: string,
) {
  const erro = await promessa.then(
    () => {
      throw new Error('Deveria ter falhado, mas deu certo');
    },
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(classe);
  expect((erro as HttpException).getResponse()).toMatchObject({ codigo });
}

describe('MovimentacoesService — preenchimento da NF da venda (banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let service: MovimentacoesService;
  let c: Cenario;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    service = criarMovimentacoesService(banco.db);
  });
  beforeEach(async () => {
    await banco.limpar();
    c = await criarCenario(banco.db);
  });
  afterAll(() => banco.encerrar());

  const criarVendaSemNf = async () => {
    const r = await service.registrarVendaColeta(
      {
        cacambaId: c.cacambas.cheia.id,
        materialId: c.materiais.material1.id,
        pesoBrutoKg: 12410,
      },
      c.usuario.id,
    );
    return r.movimentacao;
  };

  it('lista só as vendas sem NF; preencher ou estornar tira da lista', async () => {
    const pendentes = async () => (await service.listar({ nfPendente: true })).map((m) => m.id);
    const estornada = await criarVendaSemNf();
    expect(await pendentes()).toEqual([estornada.id]);
    await service.estornarMovimentacao(estornada.id, { justificativa: 'Lançada por engano' }, c.usuario.id);
    expect(await pendentes()).toEqual([]);

    const venda = await criarVendaSemNf();
    expect(await pendentes()).toEqual([venda.id]);
    const outras = await service.listar({ nfPendente: false });
    expect(outras.map((m) => m.id)).toContain(estornada.id);
    expect(outras.map((m) => m.id)).not.toContain(venda.id);

    await service.preencherNfVenda(venda.id, { numeroNf: 'NF-1' }, c.usuario.id);
    expect(await pendentes()).toEqual([]);
  });

  it('preenche a NF pendente, registra quem preencheu e quando, sem alterar peso/material/caçamba', async () => {
    const venda = await criarVendaSemNf();
    expect(venda.numeroNf).toBeNull();
    expect(venda.nfPreenchidaPor).toBeNull();
    expect(venda.nfPreenchidaEm).toBeNull();

    const [balanca] = await banco.db
      .insert(usuarios)
      .values({
        tenantId: c.empresa.id,
        nome: 'Operador Balança',
        email: 'balanca-nf@teste.local',
        senhaHash: await hashSenha('senha-teste-12345'),
        perfil: 'CONTROLE',
      })
      .returning();

    const [cacambaAntes] = await banco.db.select().from(cacambas).where(eq(cacambas.id, c.cacambas.cheia.id));
    const momento = new Date('2026-11-05T14:30:00.000Z');

    const { movimentacao } = await service.preencherNfVenda(venda.id, { numeroNf: 'NF-98765' }, balanca.id, momento);

    expect(movimentacao).toMatchObject({
      id: venda.id,
      tipoOperacao: 'VENDA_COLETA',
      numeroNf: 'NF-98765',
      usuario: { id: c.usuario.id },
      nfPreenchidaPor: { id: balanca.id, nome: 'Operador Balança' },
      pesoBrutoKg: venda.pesoBrutoKg,
      pesoLiquidoKg: venda.pesoLiquidoKg,
      material: venda.material,
    });
    expect(movimentacao.nfPreenchidaEm?.toISOString()).toBe(momento.toISOString());

    const [cacambaDepois] = await banco.db.select().from(cacambas).where(eq(cacambas.id, c.cacambas.cheia.id));
    expect(cacambaDepois).toEqual(cacambaAntes);
  });

  it('404 para movimentação inexistente', async () => {
    await esperarErro(
      service.preencherNfVenda(UUID_INEXISTENTE, { numeroNf: '12345' }, c.usuario.id),
      NotFoundException,
      'MOVIMENTACAO_NAO_ENCONTRADA',
    );
  });

  it('409 quando a movimentação não é VENDA_COLETA', async () => {
    const saida = await service.registrarSaidaVazia(
      {
        cacambaId: c.cacambas.r1.id,
        subcontratadaId: c.subcontratadas.sub1.id,
        materialId: c.materiais.material1.id,
      },
      c.usuario.id,
    );

    await esperarErro(
      service.preencherNfVenda(saida.movimentacao.id, { numeroNf: '12345' }, c.usuario.id),
      ConflictException,
      'MOVIMENTACAO_NAO_E_VENDA',
    );
  });

  it('409 quando a venda já foi criada com NF ou já teve a NF preenchida', async () => {
    const vendaComNf = await service.registrarVendaColeta(
      {
        cacambaId: c.cacambas.cheia.id,
        materialId: c.materiais.material1.id,
        pesoBrutoKg: 12410,
        numeroNf: '55555',
      },
      c.usuario.id,
    );

    await esperarErro(
      service.preencherNfVenda(vendaComNf.movimentacao.id, { numeroNf: '66666' }, c.usuario.id),
      ConflictException,
      'NF_VENDA_JA_PREENCHIDA',
    );
  });

  it('concorrência (for update): dois preenchimentos simultâneos → 1 sucesso e 1 409 NF_VENDA_JA_PREENCHIDA', async () => {
    const venda = await criarVendaSemNf();

    const resultados = await Promise.allSettled([
      service.preencherNfVenda(venda.id, { numeroNf: 'NF-1' }, c.usuario.id),
      service.preencherNfVenda(venda.id, { numeroNf: 'NF-2' }, c.usuario.id),
    ]);

    const sucessos = resultados.filter((r) => r.status === 'fulfilled');
    const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(sucessos).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect(falhas[0].reason).toBeInstanceOf(ConflictException);
    expect((falhas[0].reason as HttpException).getResponse()).toMatchObject({ codigo: 'NF_VENDA_JA_PREENCHIDA' });
  });

  describe('correção da NF já informada', () => {
    const correcao = { numeroNf: 'NF-200', justificativa: 'Número digitado errado' };
    const linha = async (id: string) =>
      (await banco.db.select().from(movimentacoes).where(eq(movimentacoes.id, id)))[0];

    it('depois que a caçamba voltou, muda só a NF e guarda o número antigo e o motivo na auditoria', async () => {
      const venda = await criarVendaSemNf();
      await service.preencherNfVenda(venda.id, { numeroNf: 'NF-100' }, c.usuario.id);
      await service.registrarRetornoCompradora({ cacambaId: c.cacambas.cheia.id }, c.usuario.id);
      const antes = await linha(venda.id);
      const cacambasAntes = await banco.db.select().from(cacambas).orderBy(cacambas.id);
      const momento = new Date('2026-11-06T10:00:00.000Z');

      const { movimentacao } = await service.corrigirNfVenda(venda.id, correcao, c.usuario.id, momento);

      expect(movimentacao.numeroNf).toBe('NF-200');
      expect(await linha(venda.id)).toEqual({
        ...antes,
        numeroNf: 'NF-200',
        nfPreenchidaPorId: c.usuario.id,
        nfPreenchidaEm: momento,
      });
      expect(await banco.db.select().from(cacambas).orderBy(cacambas.id)).toEqual(cacambasAntes);
      const trilha = await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'NF_VENDA_CORRIGIDA'));
      expect(trilha).toHaveLength(1);
      expect(trilha[0]).toMatchObject({
        alvoId: venda.id,
        autorUsuarioId: c.usuario.id,
        estadoAnterior: { numeroNf: 'NF-100' },
        estadoNovo: { numeroNf: 'NF-200' },
        motivo: 'Número digitado errado',
      });
    });

    it('recusa NF ainda pendente, número igual ao atual e venda estornada, sem gravar nada', async () => {
      const venda = await criarVendaSemNf();
      const corrigir = (dto = correcao) => service.corrigirNfVenda(venda.id, dto, c.usuario.id);
      await esperarErro(corrigir(), ConflictException, 'NF_VENDA_PENDENTE');

      await service.preencherNfVenda(venda.id, { numeroNf: 'NF-100' }, c.usuario.id);
      const igual = corrigir({ ...correcao, numeroNf: 'NF-100' });
      await esperarErro(igual, UnprocessableEntityException, 'CORRECAO_SEM_ALTERACAO');

      await service.estornarMovimentacao(venda.id, { justificativa: 'Lançada por engano' }, c.usuario.id);
      await esperarErro(corrigir(), ConflictException, 'MOVIMENTACAO_JA_ESTORNADA');

      expect((await linha(venda.id)).numeroNf).toBe('NF-100');
      expect(await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'NF_VENDA_CORRIGIDA'))).toEqual([]);
    });

    it('duas correções simultâneas entram em fila: a segunda registra como antigo o número da primeira', async () => {
      const venda = await criarVendaSemNf();
      await service.preencherNfVenda(venda.id, { numeroNf: 'NF-100' }, c.usuario.id);

      await Promise.all(
        ['NF-201', 'NF-202'].map((numeroNf) =>
          service.corrigirNfVenda(venda.id, { ...correcao, numeroNf }, c.usuario.id),
        ),
      );

      const trilha = await banco.db.select().from(auditoria).where(eq(auditoria.acao, 'NF_VENDA_CORRIGIDA'));
      const final = (await linha(venda.id)).numeroNf;
      const intermediario = final === 'NF-201' ? 'NF-202' : 'NF-201';
      const passos = trilha.map((t) => [t.estadoAnterior, t.estadoNovo]);
      expect(passos).toHaveLength(2);
      expect(passos).toContainEqual([{ numeroNf: 'NF-100' }, { numeroNf: intermediario }]);
      expect(passos).toContainEqual([{ numeroNf: intermediario }, { numeroNf: final }]);
    });
  });
});
