import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, locais, movimentacoes } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { MovimentacaoInternaDto } from './dto/movimentacao-interna.dto';
import { MovimentacoesService } from './movimentacoes.service';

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

describe('MovimentacoesService — movimentação interna (banco de testes)', () => {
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

  const interna = (mudancas: Partial<MovimentacaoInternaDto> = {}): MovimentacaoInternaDto => ({
    cacambaId: c.cacambas.r1.id,
    localDestinoId: c.locais.misto.id,
    ...mudancas,
  });
  const registrar = (mudancas: Partial<MovimentacaoInternaDto> = {}) =>
    service.registrarMovimentacaoInterna(interna(mudancas), c.usuario.id);
  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

  describe('quando a movimentação interna é válida', () => {
    it('transfere caçamba vazia para local misto, grava histórico e incrementa versaoBackend', async () => {
      const r = await registrar({ motorista: 'Carlos', observacao: 'Organização de pátio' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'MOVIMENTACAO_INTERNA',
        cacamba: { id: c.cacambas.r1.id, numero: 'R001' },
        localOrigem: { id: c.locais.vazias.id, nome: 'Pátio Vazias' },
        localDestino: { id: c.locais.misto.id, nome: 'Pátio Misto' },
        subcontratada: null,
        material: null,
        usuario: { id: c.usuario.id },
        motorista: 'Carlos',
        taraKg: '2400.00',
        pesoBrutoKg: null,
        pesoLiquidoKg: null,
        observacao: 'Organização de pátio',
      });
      expect(r.cacamba).toMatchObject({
        local: { id: c.locais.misto.id, nome: 'Pátio Misto' },
        statusCarga: 'VAZIA',
        bloqueada: false,
      });

      const linha = await lerCacamba(c.cacambas.r1.id);
      expect(linha).toMatchObject({
        localId: c.locais.misto.id,
        subcontratadaId: null,
        statusCarga: 'VAZIA',
        materialAtualId: null,
        bloqueada: false,
        versaoBackend: 2,
      });
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('transfere caçamba cheia (inclusive bloqueada) sem alterar material, status nem bloqueio', async () => {
      await banco.db.update(cacambas).set({ bloqueada: true }).where(eq(cacambas.id, c.cacambas.cheia.id));

      const r = await registrar({ cacambaId: c.cacambas.cheia.id, localDestinoId: c.locais.misto.id });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'MOVIMENTACAO_INTERNA',
        localOrigem: { id: c.locais.cheias.id },
        localDestino: { id: c.locais.misto.id },
        material: { id: c.materiais.material1.id, nome: 'Material 1' },
      });
      const linha = await lerCacamba(c.cacambas.cheia.id);
      expect(linha).toMatchObject({
        localId: c.locais.misto.id,
        statusCarga: 'CHEIA_P_VENDA',
        materialAtualId: c.materiais.material1.id,
        bloqueada: true,
        versaoBackend: 2,
      });
    });

    it('transfere fixa em enchimento para outro local de fixas ou misto', async () => {
      const [outraBaia] = await banco.db
        .insert(locais)
        .values({ tenantId: c.empresa.id, nome: 'Baia Fixas 2', funcao: 'FIXAS' })
        .returning();

      const r = await registrar({ cacambaId: c.cacambas.fixa.id, localDestinoId: outraBaia.id });
      expect(r.cacamba).toMatchObject({
        local: { id: outraBaia.id, nome: 'Baia Fixas 2' },
        statusCarga: 'EM_ENCHIMENTO',
        materialAtual: { id: c.materiais.material1.id },
      });
    });

    it('move caçamba de giro vazia para baia de fixas com material obrigatório e estorna de volta para vazia', async () => {
      const r = await registrar({
        cacambaId: c.cacambas.r1.id,
        localDestinoId: c.locais.fixas.id,
        materialId: c.materiais.material1.id,
      });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'MOVIMENTACAO_INTERNA',
        localOrigem: { id: c.locais.vazias.id },
        localDestino: { id: c.locais.fixas.id },
        material: { id: c.materiais.material1.id, nome: 'Material 1' },
      });
      expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({
        localId: c.locais.fixas.id,
        subcontratadaId: null,
        statusCarga: 'EM_ENCHIMENTO',
        materialAtualId: c.materiais.material1.id,
      });

      await service.estornarMovimentacao(r.movimentacao.id, { justificativa: 'Lançamento incorreto' }, c.usuario.id);
      expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({
        localId: c.locais.vazias.id,
        subcontratadaId: null,
        statusCarga: 'VAZIA',
        materialAtualId: null,
      });
    });
  });

  describe('recusas de cadastro, estado e regra', () => {
    it('404 para caçamba inexistente', async () => {
      await esperarErro(registrar({ cacambaId: 999999 }), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('422 para vazia indo para fixas sem material ou com material inexistente', async () => {
      await esperarErro(
        registrar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.fixas.id }),
        UnprocessableEntityException,
        'MATERIAL_OBRIGATORIO',
      );
      await esperarErro(
        registrar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.fixas.id, materialId: 999999 }),
        UnprocessableEntityException,
        'MATERIAL_NAO_ENCONTRADO',
      );
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('422 para local de destino inexistente ou inativo', async () => {
      await esperarErro(registrar({ localDestinoId: 999999 }), UnprocessableEntityException, 'LOCAL_NAO_ENCONTRADO');

      const [inativo] = await banco.db
        .insert(locais)
        .values({ tenantId: c.empresa.id, nome: 'Pátio Desativado', funcao: 'MISTO', ativo: false })
        .returning();
      await esperarErro(registrar({ localDestinoId: inativo.id }), UnprocessableEntityException, 'LOCAL_INATIVO');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('409 para caçamba em subcontratada ou coletada', async () => {
      await esperarErro(registrar({ cacambaId: c.cacambas.naSub.id }), ConflictException, 'CACAMBA_NA_SUBCONTRATADA');
      await esperarErro(registrar({ cacambaId: c.cacambas.coletada.id }), ConflictException, 'CACAMBA_COLETADA');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('422 para mesmo local ou função incompatível', async () => {
      await esperarErro(
        registrar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.vazias.id }),
        UnprocessableEntityException,
        'MESMO_LOCAL',
      );
      await esperarErro(
        registrar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.cheias.id }),
        UnprocessableEntityException,
        'LOCAL_INADEQUADO',
      );
      await esperarErro(
        registrar({ cacambaId: c.cacambas.cheia.id, localDestinoId: c.locais.fora.id }),
        UnprocessableEntityException,
        'LOCAL_INADEQUADO',
      );
      expect(await totalMovimentacoes()).toBe(0);
    });
  });

  describe('concorrência (for update)', () => {
    it('serializa duas transferências simultâneas para o mesmo destino: uma passa e a outra recebe MESMO_LOCAL', async () => {
      const resultados = await Promise.allSettled([
        registrar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id }),
        registrar({ cacambaId: c.cacambas.r1.id, localDestinoId: c.locais.misto.id }),
      ]);

      const sucessos = resultados.filter((r) => r.status === 'fulfilled');
      const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(sucessos).toHaveLength(1);
      expect(falhas).toHaveLength(1);
      expect(falhas[0].reason).toBeInstanceOf(UnprocessableEntityException);
      expect((falhas[0].reason as HttpException).getResponse()).toMatchObject({ codigo: 'MESMO_LOCAL' });

      expect(await totalMovimentacoes()).toBe(1);
      expect((await lerCacamba(c.cacambas.r1.id)).versaoBackend).toBe(2);
    });
  });
});
