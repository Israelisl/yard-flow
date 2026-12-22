import { ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, locais, movimentacoes, programacoesColeta, subcontratadas } from '../../db/schema';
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

describe('MovimentacoesService — estorno de movimentação (banco de testes)', () => {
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

  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

  it('estorna a última movimentação restaurando o estado anterior sem apagar o registro original', async () => {
    const saida = await service.registrarSaidaVazia(
      {
        cacambaId: c.cacambas.r1.id,
        subcontratadaId: c.subcontratadas.sub1.id,
        materialId: c.materiais.material1.id,
      },
      c.usuario.id,
    );

    const estorno = await service.estornarMovimentacao(
      saida.movimentacao.id,
      { justificativa: 'Caçamba lançada por engano', observacao: 'Operador corrigiu no pátio' },
      c.usuario.id,
    );

    expect(estorno.parEstornado).toBeNull();
    expect(estorno.movimentacao).toMatchObject({
      tipoOperacao: 'ESTORNO',
      estornaMovimentacaoId: saida.movimentacao.id,
      justificativa: 'Caçamba lançada por engano',
      observacao: 'Operador corrigiu no pátio',
      localDestino: { id: c.locais.vazias.id },
    });
    expect(estorno.cacamba).toMatchObject({
      statusCarga: 'VAZIA',
      local: { id: c.locais.vazias.id },
      subcontratada: null,
      materialAtual: null,
    });

    const linha = await lerCacamba(c.cacambas.r1.id);
    expect(linha).toMatchObject({
      localId: c.locais.vazias.id,
      subcontratadaId: null,
      statusCarga: 'VAZIA',
      materialAtualId: null,
      bloqueada: false,
      versaoBackend: 3,
    });

    // trilha de auditoria intacta: original + estorno permanecem no banco
    expect(await totalMovimentacoes()).toBe(2);
    const historico = await service.listar({ cacambaId: c.cacambas.r1.id });
    expect(historico.map((m) => m.tipoOperacao)).toEqual(['ESTORNO', 'SAIDA_VAZIA']);
  });

  it('recusa devolver a caçamba a local que foi desativado ou mudou de função depois do lançamento', async () => {
    const saida = await service.registrarSaidaVazia(
      {
        cacambaId: c.cacambas.r1.id,
        subcontratadaId: c.subcontratadas.sub1.id,
        materialId: c.materiais.material1.id,
      },
      c.usuario.id,
    );
    const estornar = () =>
      service.estornarMovimentacao(saida.movimentacao.id, { justificativa: 'Lançada por engano' }, c.usuario.id);
    const mudarLocal = (dados: Partial<typeof locais.$inferInsert>) =>
      banco.db.update(locais).set(dados).where(eq(locais.id, c.locais.vazias.id));

    await mudarLocal({ ativo: false });
    await esperarErro(estornar(), ConflictException, 'ESTORNO_DESTINO_INDISPONIVEL');
    await mudarLocal({ ativo: true, funcao: 'CHEIAS_VENDA' });
    await esperarErro(estornar(), ConflictException, 'ESTORNO_DESTINO_INDISPONIVEL');
    expect(await totalMovimentacoes()).toBe(1);

    await mudarLocal({ funcao: 'VAZIAS_GIRO' });
    expect((await estornar()).cacamba.statusCarga).toBe('VAZIA');
  });

  it('recusa devolver a caçamba a unidade externa que foi desativada', async () => {
    const enviada = {
      cacambaId: c.cacambas.r1.id,
      subcontratadaId: c.subcontratadas.sub1.id,
      materialId: c.materiais.material1.id,
    };
    await service.registrarSaidaVazia(enviada, c.usuario.id);
    const retorno = await service.registrarRetornoCheia(
      {
        cacambaId: enviada.cacambaId,
        pesoBrutoKg: 12400,
        numeroNf: 'NF-101',
        pesoNfKg: 10000,
        localDestinoId: c.locais.cheias.id,
      },
      c.usuario.id,
    );
    await banco.db.update(subcontratadas).set({ ativo: false }).where(eq(subcontratadas.id, enviada.subcontratadaId));
    await esperarErro(
      service.estornarMovimentacao(retorno.movimentacao.id, { justificativa: 'Lançada por engano' }, c.usuario.id),
      ConflictException,
      'ESTORNO_DESTINO_INDISPONIVEL',
    );
  });

  it('recusa estornar movimentação que não é a última válida, mas permite após estornar a mais recente', async () => {
    const t1 = new Date('2026-11-01T10:00:00Z');
    const t2 = new Date('2026-11-01T11:00:00Z');
    const t3 = new Date('2026-11-01T12:00:00Z');

    const saida = await service.registrarSaidaVazia(
      {
        cacambaId: c.cacambas.r1.id,
        subcontratadaId: c.subcontratadas.sub1.id,
        materialId: c.materiais.material1.id,
        dataHora: t1.toISOString(),
      },
      c.usuario.id,
      t1,
    );
    const retorno = await service.registrarRetornoCheia(
      {
        cacambaId: c.cacambas.r1.id,
        pesoBrutoKg: 12400,
        numeroNf: 'NF-100',
        pesoNfKg: 10000,
        localDestinoId: c.locais.cheias.id,
        dataHora: t2.toISOString(),
      },
      c.usuario.id,
      t2,
    );

    await esperarErro(
      service.estornarMovimentacao(
        saida.movimentacao.id,
        { justificativa: 'Tentativa fora de ordem' },
        c.usuario.id,
        t3,
      ),
      ConflictException,
      'APENAS_ULTIMA_MOVIMENTACAO_PODE_SER_ESTORNADA',
    );

    // estorna o retorno primeiro -> caçamba volta para EM_ENCHIMENTO na subcontratada
    await service.estornarMovimentacao(retorno.movimentacao.id, { justificativa: 'Erro no retorno' }, c.usuario.id, t3);
    expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({
      statusCarga: 'EM_ENCHIMENTO',
      subcontratadaId: c.subcontratadas.sub1.id,
      localId: null,
    });

    // agora a saída passou a ser a última movimentação válida e pode ser estornada
    await service.estornarMovimentacao(saida.movimentacao.id, { justificativa: 'Erro na saída' }, c.usuario.id, t3);
    expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({
      statusCarga: 'VAZIA',
      localId: c.locais.vazias.id,
      subcontratadaId: null,
      materialAtualId: null,
    });
  });

  it('recusa 404 para inexistente, 409 para estorno de estorno e 409 para estorno duplo', async () => {
    await esperarErro(
      service.estornarMovimentacao(UUID_INEXISTENTE, { justificativa: 'Inexistente' }, c.usuario.id),
      NotFoundException,
      'MOVIMENTACAO_NAO_ENCONTRADA',
    );

    const interna = await service.registrarMovimentacaoInterna(
      { cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id },
      c.usuario.id,
    );
    const estorno = await service.estornarMovimentacao(
      interna.movimentacao.id,
      { justificativa: 'Movimentação errada' },
      c.usuario.id,
    );

    await esperarErro(
      service.estornarMovimentacao(estorno.movimentacao.id, { justificativa: 'Estornar o estorno' }, c.usuario.id),
      ConflictException,
      'MOVIMENTACAO_E_ESTORNO',
    );
    await esperarErro(
      service.estornarMovimentacao(interna.movimentacao.id, { justificativa: 'Estorno repetido' }, c.usuario.id),
      ConflictException,
      'MOVIMENTACAO_JA_ESTORNADA',
    );
  });

  describe('troca de fixas pareada (grupoTrocaId)', () => {
    const executarTroca = async () => {
      // torna a coletada SOMENTE_FIXA do mesmo tipo da fixa (ROLL_ON_RETA) para trocar na baia
      await banco.db.update(cacambas).set({ perfilUso: 'SOMENTE_FIXA' }).where(eq(cacambas.id, c.cacambas.coletada.id));

      return service.registrarRetornoCompradora(
        {
          cacambaId: c.cacambas.coletada.id,
          cacambaSubstituidaId: c.cacambas.fixa.id,
        },
        c.usuario.id,
      );
    };

    it('estorna o par atomicamente e restaura ambas as caçambas preservando o histórico', async () => {
      const troca = await executarTroca();
      expect(troca.substituida).not.toBeNull();

      const res = await service.estornarMovimentacao(
        troca.movimentacao.id,
        { justificativa: 'Troca lançada na baia errada' },
        c.usuario.id,
      );

      expect(res.parEstornado).not.toBeNull();
      expect(res.movimentacao.estornaMovimentacaoId).toBe(troca.movimentacao.id);
      expect(res.parEstornado!.movimentacao.estornaMovimentacaoId).toBe(troca.substituida!.movimentacao.id);
      expect(res.movimentacao.grupoTrocaId).toBeTruthy();
      expect(res.parEstornado!.movimentacao.grupoTrocaId).toBe(res.movimentacao.grupoTrocaId);

      // coletada voltou para COLETADA fora de operação sem material
      expect(await lerCacamba(c.cacambas.coletada.id)).toMatchObject({
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
        materialAtualId: null,
      });
      // fixa voltou para EM_ENCHIMENTO na baia com Material 1
      expect(await lerCacamba(c.cacambas.fixa.id)).toMatchObject({
        statusCarga: 'EM_ENCHIMENTO',
        localId: c.locais.fixas.id,
        materialAtualId: c.materiais.material1.id,
      });
      expect(await totalMovimentacoes()).toBe(4);
    });

    it('recusa estornar a troca se uma das caçambas já teve movimentação posterior', async () => {
      const troca = await executarTroca();
      await service.registrarVendaColeta(
        {
          cacambaId: c.cacambas.fixa.id,
          materialId: c.materiais.material1.id,
          pesoBrutoKg: 10390,
        },
        c.usuario.id,
      );

      await esperarErro(
        service.estornarMovimentacao(troca.movimentacao.id, { justificativa: 'Tentativa após venda' }, c.usuario.id),
        ConflictException,
        'APENAS_ULTIMA_MOVIMENTACAO_PODE_SER_ESTORNADA',
      );
    });

    it('concorrência em sentidos opostos na troca: sem deadlock e sem estorno duplo (1 sucesso + 1 409)', async () => {
      const troca = await executarTroca();

      // uma requisição pede estorno pelo ID do retorno e outra simultânea pelo ID da troca_fixa
      const resultados = await Promise.allSettled([
        service.estornarMovimentacao(troca.movimentacao.id, { justificativa: 'Estorno concorrente 1' }, c.usuario.id),
        service.estornarMovimentacao(
          troca.substituida!.movimentacao.id,
          { justificativa: 'Estorno concorrente 2' },
          c.usuario.id,
        ),
      ]);

      const sucessos = resultados.filter((r) => r.status === 'fulfilled');
      const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(sucessos).toHaveLength(1);
      expect(falhas).toHaveLength(1);
      expect(falhas[0].reason).toBeInstanceOf(ConflictException);
      expect((falhas[0].reason as HttpException).getResponse()).toMatchObject({ codigo: 'MOVIMENTACAO_JA_ESTORNADA' });
      expect(await totalMovimentacoes()).toBe(4);
    });
  });

  describe('efeitos do estorno fora da caçamba', () => {
    const agendar = async () =>
      (
        await banco.db
          .insert(programacoesColeta)
          .values({
            tenantId: c.usuario.tenantId,
            dataPrevista: '2026-12-20',
            cacambaId: c.cacambas.cheia.id,
            compradoraId: c.compradoras.A.id,
            criadoPorId: c.usuario.id,
          })
          .returning()
      )[0].id;
    const lerProgramacao = async (id: number) =>
      (await banco.db.select().from(programacoesColeta).where(eq(programacoesColeta.id, id)))[0];
    const vender = (dataHora?: string) =>
      service.registrarVendaColeta(
        {
          cacambaId: c.cacambas.cheia.id,
          materialId: c.materiais.material1.id,
          pesoBrutoKg: 12410,
          dataHora,
        },
        c.usuario.id,
      );

    it('estornar a venda reabre a coleta que ela tinha concluído', async () => {
      const id = await agendar();
      const venda = await vender();
      expect(await lerProgramacao(id)).toMatchObject({ status: 'CONCLUIDA' });

      await service.estornarMovimentacao(venda.movimentacao.id, { justificativa: 'Venda errada' }, c.usuario.id);
      expect(await lerProgramacao(id)).toMatchObject({ status: 'AGENDADA', concluidaPorMovimentacaoId: null });
    });

    it('estornar o retorno cancela a coleta agendada, pois a caçamba deixou de estar cheia', async () => {
      await service.registrarSaidaVazia(
        {
          cacambaId: c.cacambas.r1.id,
          subcontratadaId: c.subcontratadas.sub1.id,
          materialId: c.materiais.material1.id,
        },
        c.usuario.id,
      );
      const retorno = await service.registrarRetornoCheia(
        {
          cacambaId: c.cacambas.r1.id,
          pesoBrutoKg: 12400,
          numeroNf: 'NF-1',
          pesoNfKg: 10000,
          localDestinoId: c.locais.cheias.id,
        },
        c.usuario.id,
      );
      const id = await agendar();
      await banco.db
        .update(programacoesColeta)
        .set({ cacambaId: c.cacambas.r1.id })
        .where(eq(programacoesColeta.id, id));

      await service.estornarMovimentacao(retorno.movimentacao.id, { justificativa: 'Retorno errado' }, c.usuario.id);
      expect(await lerProgramacao(id)).toMatchObject({ status: 'CANCELADA' });
    });

    it('venda estornada não recebe NF e pode ser relançada com o horário real', async () => {
      const horarioReal = new Date(Date.now() - 6 * 60 * 60_000).toISOString();
      const venda = await vender();
      await service.estornarMovimentacao(venda.movimentacao.id, { justificativa: 'Horário errado' }, c.usuario.id);

      await esperarErro(
        service.preencherNfVenda(venda.movimentacao.id, { numeroNf: 'NF-9' }, c.usuario.id),
        ConflictException,
        'MOVIMENTACAO_JA_ESTORNADA',
      );

      const relancada = await vender(horarioReal);
      expect(new Date(relancada.movimentacao.dataHora).toISOString()).toBe(horarioReal);
    });
  });
});
