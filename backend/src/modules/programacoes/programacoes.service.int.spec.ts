import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacambas } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { criarMovimentacoesService, criarTenantDbDeTeste } from '../../test-utils/servicos';
import { MovimentacoesService } from '../movimentacoes/movimentacoes.service';
import { ProgramacoesService } from './programacoes.service';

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

describe('ProgramacoesService — programação diária de coletas (banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let service: ProgramacoesService;
  let movimentacoesService: MovimentacoesService;
  let c: Cenario;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    const tenantDb = criarTenantDbDeTeste(banco.db);
    service = new ProgramacoesService(tenantDb, new AuditoriaService(tenantDb));
    movimentacoesService = criarMovimentacoesService(banco.db);
  });
  beforeEach(async () => {
    await banco.limpar();
    c = await criarCenario(banco.db);
  });
  afterAll(() => banco.encerrar());

  it('agenda caçamba cheia desbloqueada e conclui automaticamente ao registrar venda-coleta', async () => {
    const prog = await service.criar(
      {
        cacambaId: c.cacambas.cheia.id,
        compradoraId: c.compradoras.A.id,
        dataPrevista: '2099-12-20',
        observacao: 'Coleta 08h',
      },
      c.usuario.id,
    );

    expect(prog).toMatchObject({
      dataPrevista: '2099-12-20',
      status: 'AGENDADA',
      cacamba: { id: c.cacambas.cheia.id, numero: 'R020' },
      compradora: { id: c.compradoras.A.id, nome: 'Compradora A' },
      observacao: 'Coleta 08h',
    });

    const venda = await movimentacoesService.registrarVendaColeta(
      {
        cacambaId: c.cacambas.cheia.id,
        materialId: c.materiais.material1.id,
        pesoBrutoKg: 12410,
      },
      c.usuario.id,
    );

    const lista = await service.listar({ dataPrevista: '2099-12-20' });
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      id: prog.id,
      status: 'CONCLUIDA',
      concluidaPorMovimentacaoId: venda.movimentacao.id,
    });
  });

  it('recusa caçamba inexistente, vazia, bloqueada ou compradora inativa', async () => {
    await esperarErro(
      service.criar({ cacambaId: 999999, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-20' }, c.usuario.id),
      NotFoundException,
      'CACAMBA_NAO_ENCONTRADA',
    );
    await esperarErro(
      service.criar(
        { cacambaId: c.cacambas.r1.id, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-20' },
        c.usuario.id,
      ),
      ConflictException,
      'CACAMBA_NAO_ESTA_CHEIA',
    );

    await banco.db.update(cacambas).set({ bloqueada: true }).where(eq(cacambas.id, c.cacambas.cheia.id));
    await esperarErro(
      service.criar(
        { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-20' },
        c.usuario.id,
      ),
      ConflictException,
      'CACAMBA_BLOQUEADA_PARA_PROGRAMACAO',
    );

    await banco.db.update(cacambas).set({ bloqueada: false }).where(eq(cacambas.id, c.cacambas.cheia.id));
    await esperarErro(
      service.criar(
        { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.inativa.id, dataPrevista: '2099-12-20' },
        c.usuario.id,
      ),
      UnprocessableEntityException,
      'COMPRADORA_INATIVA',
    );
  });

  it('recusa compradora que não é a do material da caçamba', async () => {
    await esperarErro(
      service.criar(
        { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.B.id, dataPrevista: '2099-12-20' },
        c.usuario.id,
      ),
      UnprocessableEntityException,
      'COMPRADORA_DE_OUTRO_MATERIAL',
    );
  });

  it('recusa data anterior a hoje em São Paulo, mesmo quando em UTC já é o dia seguinte', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2099-12-21T01:00:00Z') }); // 22h do dia 20
    try {
      const em = (dataPrevista: string) =>
        service.criar({ cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista }, c.usuario.id);
      await esperarErro(em('2099-12-19'), UnprocessableEntityException, 'DATA_PREVISTA_NO_PASSADO');
      expect((await em('2099-12-20')).status).toBe('AGENDADA');
    } finally {
      vi.useRealTimers();
    }
  });

  it('pagina a partir da data mais recente e mantém a ordem de data na resposta', async () => {
    for (const dataPrevista of ['2099-12-20', '2099-12-22', '2099-12-21']) {
      const { id } = await service.criar(
        { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista },
        c.usuario.id,
      );
      await service.cancelar(id, c.usuario.id);
    }
    const datas = async (f: object) => (await service.listar(f)).map((p) => p.dataPrevista);
    expect(await datas({})).toEqual(['2099-12-20', '2099-12-21', '2099-12-22']);
    expect(await datas({ limite: 2 })).toEqual(['2099-12-21', '2099-12-22']);
    expect(await datas({ limite: 2, deslocamento: 2 })).toEqual(['2099-12-20']);
  });

  it('permite reagendar após cancelar a programação anterior', async () => {
    const primeira = await service.criar(
      { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-20' },
      c.usuario.id,
    );
    const cancelada = await service.cancelar(primeira.id, c.usuario.id);
    expect(cancelada.status).toBe('CANCELADA');

    const segunda = await service.criar(
      { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-21' },
      c.usuario.id,
    );
    expect(segunda.status).toBe('AGENDADA');
  });

  it('concorrência: dois agendamentos simultâneos para a mesma caçamba → 1 sucesso e 1 409 CACAMBA_JA_PROGRAMADA', async () => {
    const resultados = await Promise.allSettled([
      service.criar(
        { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-20' },
        c.usuario.id,
      ),
      service.criar(
        { cacambaId: c.cacambas.cheia.id, compradoraId: c.compradoras.A.id, dataPrevista: '2099-12-20' },
        c.usuario.id,
      ),
    ]);

    const sucessos = resultados.filter((r) => r.status === 'fulfilled');
    const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(sucessos).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect(falhas[0].reason).toBeInstanceOf(ConflictException);
    expect((falhas[0].reason as HttpException).getResponse()).toMatchObject({ codigo: 'CACAMBA_JA_PROGRAMADA' });
  });
});
