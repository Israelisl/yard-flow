import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, movimentacoes } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { SaidaVaziaDto } from './dto/saida-vazia.dto';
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

describe('MovimentacoesService — saída vazia (banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let service: MovimentacoesService;
  let c: Cenario;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    service = criarMovimentacoesService(banco.db);
  });
  beforeEach(async () => {
    await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
    await banco.limpar();
    c = await criarCenario(banco.db);
  });
  afterAll(() => banco.encerrar());

  const saida = (mudancas: Partial<SaidaVaziaDto> = {}): SaidaVaziaDto => ({
    cacambaId: c.cacambas.r1.id,
    subcontratadaId: c.subcontratadas.sub1.id,
    materialId: c.materiais.material1.id,
    ...mudancas,
  });
  const registrar = (mudancas: Partial<SaidaVaziaDto> = {}) =>
    service.registrarSaidaVazia(saida(mudancas), c.usuario.id);
  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;

  describe('quando a saída é válida', () => {
    it('grava a movimentação e leva a caçamba para a subcontratada, com o material', async () => {
      const r = await registrar({ motorista: 'José da Silva', observacao: 'Turno da manhã' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'SAIDA_VAZIA',
        cacamba: { id: c.cacambas.r1.id, numero: 'R001' },
        localOrigem: { nome: 'Pátio Vazias' },
        localDestino: null,
        subcontratada: { nome: 'Subcontratada 1' },
        material: { nome: 'Material 1' },
        usuario: { id: c.usuario.id },
        motorista: 'José da Silva',
        observacao: 'Turno da manhã',
        taraKg: '2400.00',
        pesoBrutoKg: null,
        pesoLiquidoKg: null,
        numeroNf: null,
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'EM_ENCHIMENTO',
        local: null,
        subcontratada: { nome: 'Subcontratada 1' },
        materialAtual: { nome: 'Material 1' },
      });

      const linha = await lerCacamba(c.cacambas.r1.id);
      expect(linha).toMatchObject({
        localId: null,
        subcontratadaId: c.subcontratadas.sub1.id,
        statusCarga: 'EM_ENCHIMENTO',
        materialAtualId: c.materiais.material1.id,
        bloqueada: false,
        versaoBackend: 2,
      });
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('usa a tara cadastrada, ou a informada para a viagem sem mexer no cadastro', async () => {
      const padrao = await registrar({ cacambaId: c.cacambas.r1.id });
      expect(padrao.movimentacao.taraKg).toBe('2400.00');

      const ajustada = await registrar({ cacambaId: c.cacambas.r2.id, taraKg: 2351.5 });
      expect(ajustada.movimentacao.taraKg).toBe('2351.50');
      expect((await lerCacamba(c.cacambas.r2.id)).taraPadraoKg).toBe('2350.00');
    });

    it('trata null como "não informado" na tara, na data, no motorista e na observação', async () => {
      const corpo = { ...saida(), taraKg: null, dataHora: null, motorista: null, observacao: null };
      const r = await service.registrarSaidaVazia(corpo as unknown as SaidaVaziaDto, c.usuario.id);

      expect(r.movimentacao).toMatchObject({ taraKg: '2400.00', motorista: null, observacao: null });
      expect(Math.abs(Date.now() - r.movimentacao.dataHora.getTime())).toBeLessThan(60_000);
    });

    it('grava a data informada e a usa como data de atualização da caçamba', async () => {
      const dataHora = '2026-10-30T11:00:00.000Z';
      const r = await registrar({ dataHora });

      expect(r.movimentacao.dataHora.toISOString()).toBe(dataHora);
      expect((await lerCacamba(c.cacambas.r1.id)).dataAtualizacao.toISOString()).toBe(dataHora);
    });

    it('aceita as combinações permitidas de caçamba e material', async () => {
      await registrar({ cacambaId: c.cacambas.r1.id, materialId: c.materiais.materialRollOn.id });
      await registrar({ cacambaId: c.cacambas.p1.id, materialId: c.materiais.material1.id });
      await registrar({ cacambaId: c.cacambas.pb.id, materialId: c.materiais.material3.id });
      expect(await totalMovimentacoes()).toBe(3);
    });
  });

  describe('quando algo não permite a saída', () => {
    it('caçamba inexistente → 404', async () => {
      await esperarErro(registrar({ cacambaId: 99999 }), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
    });

    it('subcontratada ou material inexistentes → 422', async () => {
      await esperarErro(
        registrar({ subcontratadaId: 99999 }),
        UnprocessableEntityException,
        'SUBCONTRATADA_NAO_ENCONTRADA',
      );
      await esperarErro(registrar({ materialId: 99999 }), UnprocessableEntityException, 'MATERIAL_NAO_ENCONTRADO');
    });

    it('caçamba que já está na subcontratada → 409', async () => {
      await esperarErro(
        registrar({ cacambaId: c.cacambas.naSub.id }),
        ConflictException,
        'CACAMBA_JA_NA_SUBCONTRATADA',
      );
    });

    it('caçamba cheia ou coletada → 409', async () => {
      await esperarErro(registrar({ cacambaId: c.cacambas.cheia.id }), ConflictException, 'CACAMBA_NAO_ESTA_VAZIA');
      await esperarErro(registrar({ cacambaId: c.cacambas.coletada.id }), ConflictException, 'CACAMBA_NAO_ESTA_VAZIA');
    });

    it('caçamba somente-fixa → 422', async () => {
      await esperarErro(
        registrar({ cacambaId: c.cacambas.fixa.id }),
        UnprocessableEntityException,
        'CACAMBA_SOMENTE_FIXA',
      );
    });

    it('cadastros inativos → 422', async () => {
      await esperarErro(
        registrar({ subcontratadaId: c.subcontratadas.inativa.id }),
        UnprocessableEntityException,
        'SUBCONTRATADA_INATIVA',
      );
      await esperarErro(
        registrar({ materialId: c.materiais.materialInativo.id }),
        UnprocessableEntityException,
        'MATERIAL_INATIVO',
      );
      await esperarErro(
        registrar({ materialId: c.materiais.materialDeCompradoraInativa.id }),
        UnprocessableEntityException,
        'COMPRADORA_INATIVA',
      );
    });

    it('material de compradora que não atende o proprietário → 422', async () => {
      await esperarErro(
        registrar({ cacambaId: c.cacambas.r1.id, materialId: c.materiais.material3.id }),
        UnprocessableEntityException,
        'MATERIAL_DE_OUTRO_PROPRIETARIO',
      );
      await esperarErro(
        registrar({ cacambaId: c.cacambas.pb.id, materialId: c.materiais.material1.id }),
        UnprocessableEntityException,
        'MATERIAL_DE_OUTRO_PROPRIETARIO',
      );
    });

    it('material só de roll-on em caçamba poli → 422', async () => {
      await esperarErro(
        registrar({ cacambaId: c.cacambas.p1.id, materialId: c.materiais.materialRollOn.id }),
        UnprocessableEntityException,
        'MATERIAL_SO_ROLL_ON',
      );
    });

    it('data no futuro → 422', async () => {
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await esperarErro(registrar({ dataHora: amanha }), UnprocessableEntityException, 'DATA_NO_FUTURO');
    });

    it('data anterior à última movimentação da caçamba → 422', async () => {
      await banco.db.insert(movimentacoes).values({
        tenantId: c.empresa.id,
        tipoOperacao: 'RETORNO_CHEIA',
        cacambaId: c.cacambas.r2.id,
        usuarioId: c.usuario.id,
        taraKg: '2350.00',
        dataHora: new Date('2026-10-31T12:00:00Z'),
      });
      await esperarErro(
        registrar({ cacambaId: c.cacambas.r2.id, dataHora: '2026-10-31T10:00:00.000Z' }),
        UnprocessableEntityException,
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
      );
      await registrar({ cacambaId: c.cacambas.r2.id, dataHora: '2026-10-31T13:00:00.000Z' });
    });

    it('uma recusa não deixa rastro: nada é gravado e a caçamba fica como estava', async () => {
      await esperarErro(
        registrar({ materialId: c.materiais.materialInativo.id }),
        UnprocessableEntityException,
        'MATERIAL_INATIVO',
      );

      expect(await totalMovimentacoes()).toBe(0);
      expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({
        statusCarga: 'VAZIA',
        localId: c.locais.vazias.id,
        subcontratadaId: null,
        materialAtualId: null,
        versaoBackend: 1,
      });
    });

    it('uma falha ao atualizar a caçamba desfaz a movimentação que já tinha sido inserida', async () => {
      // força um erro no UPDATE da caçamba, que acontece depois do INSERT da movimentação
      await banco.pool.query(`
        CREATE OR REPLACE FUNCTION teste_falha_update_cacamba() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'falha simulada no update'; END;
        $$ LANGUAGE plpgsql`);
      await banco.pool.query(`
        CREATE TRIGGER teste_falha BEFORE UPDATE ON cacambas
        FOR EACH ROW EXECUTE FUNCTION teste_falha_update_cacamba()`);
      try {
        const erro = await registrar().then(
          () => null,
          (e: unknown) => e,
        );
        expect(String((erro as Error | null)?.cause)).toContain('falha simulada');
      } finally {
        await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
        await banco.pool.query('DROP FUNCTION IF EXISTS teste_falha_update_cacamba()');
      }

      expect(await totalMovimentacoes()).toBe(0);
      expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({ statusCarga: 'VAZIA', versaoBackend: 1 });
    });

    it('um usuário inexistente é recusado pelo banco e não deixa rastro', async () => {
      await expect(service.registrarSaidaVazia(saida(), 99999)).rejects.toThrow();

      expect(await totalMovimentacoes()).toBe(0);
      expect((await lerCacamba(c.cacambas.r1.id)).statusCarga).toBe('VAZIA');
    });
  });

  describe('lançamentos ao mesmo tempo', () => {
    it('só um vence quando vários tentam sair com a mesma caçamba', async () => {
      const subs = [c.subcontratadas.sub1.id, c.subcontratadas.sub2.id];
      const resultados = await Promise.allSettled(
        Array.from({ length: 6 }, (_, i) => registrar({ subcontratadaId: subs[i % 2] })),
      );

      const vencedores = resultados.filter((r) => r.status === 'fulfilled');
      const recusados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(vencedores).toHaveLength(1);
      expect(recusados).toHaveLength(5);
      for (const r of recusados) {
        expect(r.reason).toBeInstanceOf(ConflictException);
        expect((r.reason as HttpException).getResponse()).toMatchObject({ codigo: 'CACAMBA_JA_NA_SUBCONTRATADA' });
      }
      expect(await totalMovimentacoes()).toBe(1);
      expect((await lerCacamba(c.cacambas.r1.id)).versaoBackend).toBe(2);
    });

    it('caçambas diferentes não se atrapalham', async () => {
      await Promise.all([
        registrar({ cacambaId: c.cacambas.r1.id }),
        registrar({ cacambaId: c.cacambas.r2.id }),
        registrar({ cacambaId: c.cacambas.p1.id }),
      ]);
      expect(await totalMovimentacoes()).toBe(3);
    });
  });

  describe('listar', () => {
    beforeEach(async () => {
      await registrar({ cacambaId: c.cacambas.r1.id, dataHora: '2026-10-30T10:00:00.000Z' });
      await registrar({
        cacambaId: c.cacambas.r2.id,
        subcontratadaId: c.subcontratadas.sub2.id,
        dataHora: '2026-10-30T12:00:00.000Z',
      });
    });

    it('traz a mais recente primeiro', async () => {
      const lista = await service.listar({});
      expect(lista.map((m) => m.cacamba.numero)).toEqual(['R002', 'R001']);
    });

    it('filtra por caçamba, subcontratada e tipo de operação', async () => {
      expect((await service.listar({ cacambaId: c.cacambas.r1.id })).map((m) => m.cacamba.numero)).toEqual(['R001']);
      expect(
        (await service.listar({ subcontratadaId: c.subcontratadas.sub2.id })).map((m) => m.cacamba.numero),
      ).toEqual(['R002']);
      expect(await service.listar({ tipoOperacao: 'SAIDA_VAZIA' })).toHaveLength(2);
      expect(await service.listar({ tipoOperacao: 'RETORNO_CHEIA' })).toHaveLength(0);
    });

    it('pagina com limite e deslocamento', async () => {
      expect((await service.listar({ limite: 1 })).map((m) => m.cacamba.numero)).toEqual(['R002']);
      expect((await service.listar({ limite: 1, deslocamento: 1 })).map((m) => m.cacamba.numero)).toEqual(['R001']);
    });
  });
});
