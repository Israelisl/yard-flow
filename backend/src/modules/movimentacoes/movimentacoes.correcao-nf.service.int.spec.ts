import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, configuracoesEmpresa, movimentacoes } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { CorrecaoNfDto } from './dto/correcao-nf.dto';
import { RetornoCheiaDto } from './dto/retorno-cheia.dto';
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

describe('MovimentacoesService — correção de NF (banco de testes)', () => {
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

  const bloquear = (mudancas: Partial<RetornoCheiaDto> = {}, servico = service) =>
    servico.registrarRetornoCheia(
      {
        cacambaId: c.cacambas.naSub.id,
        pesoBrutoKg: 13430,
        numeroNf: 'NF-1001',
        pesoNfKg: 10000,
        localDestinoId: c.locais.misto.id,
        justificativa: 'NF da subcontratada com peso diferente',
        ...mudancas,
      },
      c.usuario.id,
    );
  const corrigir = (mudancas: Partial<CorrecaoNfDto> = {}, servico = service) =>
    servico.registrarCorrecaoNf(
      {
        cacambaId: c.cacambas.naSub.id,
        pesoNfKg: 10800,
        ...mudancas,
      },
      c.usuario.id,
    );

  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const lerMovimentacoes = async () => banco.db.select().from(movimentacoes);
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;
  const novaCacamba = async (mudancas: Partial<typeof cacambas.$inferInsert> = {}) => {
    const [nova] = await banco.db
      .insert(cacambas)
      .values({
        tenantId: c.empresa.id,
        numero: 'X001',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        proprietarioId: c.transportadoras.A.id,
        taraPadraoKg: '2430.00',
        statusCarga: 'EM_ENCHIMENTO',
        subcontratadaId: c.subcontratadas.sub1.id,
        materialAtualId: c.materiais.material1.id,
        ...mudancas,
      })
      .returning();
    return nova;
  };
  const esperarSoOBloqueio = async () => {
    expect(await totalMovimentacoes()).toBe(1);
    expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({
      statusCarga: 'CHEIA_P_VENDA',
      localId: c.locais.misto.id,
      bloqueada: true,
      versaoBackend: 2,
    });
  };

  describe('quando a correção deixa a divergência dentro da tolerância', () => {
    it('libera a caçamba e grava a correção com a NF e a divergência novas', async () => {
      await bloquear();
      const r = await corrigir({ observacao: 'NF reemitida pela subcontratada' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'CORRECAO_NF',
        cacamba: { id: c.cacambas.naSub.id, numero: 'R010' },
        localOrigem: null,
        localDestino: null,
        subcontratada: { nome: 'Subcontratada 1' },
        material: { nome: 'Material 1' },
        usuario: { id: c.usuario.id },
        motorista: null,
        taraKg: '2430.00',
        pesoBrutoKg: null, // não houve pesagem nova
        pesoLiquidoKg: null,
        numeroNf: 'NF-1001', // o número não foi informado: continua o mesmo
        pesoNfKg: '10800.00',
        divergenciaPercentual: '1.85',
        justificativa: null,
        observacao: 'NF reemitida pela subcontratada',
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'CHEIA_P_VENDA',
        bloqueada: false,
        local: { nome: 'Pátio Misto' }, // a caçamba não muda de lugar
        subcontratada: null,
        materialAtual: { nome: 'Material 1' },
      });
      expect(r.avisos).toEqual([
        {
          codigo: 'CACAMBA_LIBERADA',
          mensagem: 'A divergência caiu para 1,85%, dentro da tolerância de 4,00%: a caçamba R010 foi liberada.',
        },
      ]);

      expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({
        localId: c.locais.misto.id,
        subcontratadaId: null,
        statusCarga: 'CHEIA_P_VENDA',
        materialAtualId: c.materiais.material1.id,
        bloqueada: false,
        versaoBackend: 3, // cadastro 1, retorno 2, correção 3
      });
      expect(await totalMovimentacoes()).toBe(2);
    });

    it('não altera o retorno original: a correção é um registro novo', async () => {
      await bloquear();
      const [antes] = await lerMovimentacoes();
      await corrigir();

      const todas = await lerMovimentacoes();
      expect(todas).toHaveLength(2);
      expect(todas.find((m) => m.id === antes.id)).toEqual(antes);
      expect(todas.map((m) => m.tipoOperacao).sort()).toEqual(['CORRECAO_NF', 'RETORNO_CHEIA']);
    });

    it('a divergência usa o peso líquido do retorno: 11.000 kg contra a NF corrigida', async () => {
      await bloquear();
      // |11.000 − 10.500| ÷ 10.500 = 4,76% passaria da tolerância; |11.000 − 10.700| ÷ 10.700 = 2,80% não
      const r = await corrigir({ pesoNfKg: 10700 });
      expect(r.movimentacao).toMatchObject({ pesoNfKg: '10700.00', divergenciaPercentual: '2.80' });
      expect(r.cacamba.bloqueada).toBe(false);
    });

    it('aceita corrigir o número e o peso ao mesmo tempo', async () => {
      await bloquear();
      const r = await corrigir({ numeroNf: 'NF-1002' });
      expect(r.movimentacao).toMatchObject({ numeroNf: 'NF-1002', pesoNfKg: '10800.00' });
      expect(r.cacamba.bloqueada).toBe(false);
    });

    it('4,00% exatos liberam; 4,01% já exigem justificativa', async () => {
      await bloquear({ pesoBrutoKg: 12830, pesoNfKg: 9000 }); // líquido 10.400
      const outra = await novaCacamba();
      await bloquear({ cacambaId: outra.id, pesoBrutoKg: 12831, pesoNfKg: 9000 }); // líquido 10.401

      const liberada = await corrigir({ pesoNfKg: 10000 });
      expect(liberada.movimentacao.divergenciaPercentual).toBe('4.00');
      expect(liberada.cacamba.bloqueada).toBe(false);

      await esperarErro(
        corrigir({ cacambaId: outra.id, pesoNfKg: 10000 }),
        UnprocessableEntityException,
        'JUSTIFICATIVA_OBRIGATORIA',
      );
    });

    it('a tolerância vem da configuração do sistema', async () => {
      await bloquear();
      // 10.476,19 kg: 5,00% de divergência
      await esperarErro(corrigir({ pesoNfKg: 10476.19 }), UnprocessableEntityException, 'JUSTIFICATIVA_OBRIGATORIA');
      const r = await corrigir({ pesoNfKg: 10476.19 }, criarMovimentacoesService(banco.db, 10));
      expect(r.movimentacao.divergenciaPercentual).toBe('5.00');
      expect(r.cacamba.bloqueada).toBe(false);
    });

    it('com a comparação de peso desligada, corrigir a NF libera a caçamba bloqueada antes', async () => {
      await bloquear();
      await banco.db
        .insert(configuracoesEmpresa)
        .values({ tenantId: c.empresa.id, comparacaoPesoAtiva: false })
        .onConflictDoUpdate({ target: configuracoesEmpresa.tenantId, set: { comparacaoPesoAtiva: false } });

      const r = await corrigir({ pesoNfKg: 10500 });
      expect(r.cacamba.bloqueada).toBe(false);
      expect(r.movimentacao.divergenciaPercentual).toBe('4.76');
    });

    it('usa a tara gravada no retorno, não a do cadastro de agora', async () => {
      await bloquear({ taraKg: 2500, pesoBrutoKg: 13500 }); // líquido 11.000
      await banco.db.update(cacambas).set({ taraPadraoKg: '100.00' }).where(eq(cacambas.id, c.cacambas.naSub.id));

      const r = await corrigir();
      expect(r.movimentacao).toMatchObject({ taraKg: '2500.00', divergenciaPercentual: '1.85' });
    });

    it('grava a data informada e a usa como data de atualização da caçamba', async () => {
      await bloquear();
      const r = await corrigir({ dataHora: new Date(Date.now() + 60_000).toISOString() });
      const gravada = new Date((await lerMovimentacoes()).find((m) => m.tipoOperacao === 'CORRECAO_NF')!.dataHora);
      expect(gravada.toISOString()).toBe(new Date(r.movimentacao.dataHora).toISOString());
      expect((await lerCacamba(c.cacambas.naSub.id)).dataAtualizacao.toISOString()).toBe(gravada.toISOString());
    });

    it('grava a justificativa mesmo quando ela não era necessária', async () => {
      await bloquear();
      const r = await corrigir({ justificativa: 'Subcontratada reemitiu a NF' });
      expect(r.movimentacao.justificativa).toBe('Subcontratada reemitiu a NF');
    });

    it('trata null como "não informado" no número, na justificativa, na data e na observação', async () => {
      await bloquear();
      const r = await corrigir({
        numeroNf: null,
        justificativa: null,
        dataHora: null,
        observacao: null,
      } as unknown as Partial<CorrecaoNfDto>);
      expect(r.movimentacao).toMatchObject({
        numeroNf: 'NF-1001',
        justificativa: null,
        observacao: null,
      });
      expect(r.cacamba.bloqueada).toBe(false);
    });

    it('completa o ciclo: saída vazia, retorno bloqueado e correção, na ordem do histórico', async () => {
      const r1 = c.cacambas.r1;
      await service.registrarSaidaVazia(
        {
          cacambaId: r1.id,
          subcontratadaId: c.subcontratadas.sub1.id,
          materialId: c.materiais.material1.id,
        },
        c.usuario.id,
      );
      await bloquear({ cacambaId: r1.id, pesoBrutoKg: 13400 }); // tara 2.400: líquido 11.000
      await corrigir({ cacambaId: r1.id });

      const historico = await service.listar({ cacambaId: r1.id });
      expect(historico.map((m) => m.tipoOperacao)).toEqual(['CORRECAO_NF', 'RETORNO_CHEIA', 'SAIDA_VAZIA']);
      expect(await lerCacamba(r1.id)).toMatchObject({
        statusCarga: 'CHEIA_P_VENDA',
        bloqueada: false,
        localId: c.locais.misto.id,
        versaoBackend: 4,
      });
    });
  });

  describe('quando a divergência continua acima da tolerância', () => {
    it('exige justificativa e não corrige sem ela', async () => {
      await bloquear();
      await esperarErro(corrigir({ pesoNfKg: 10500 }), UnprocessableEntityException, 'JUSTIFICATIVA_OBRIGATORIA');
      await esperarErro(
        corrigir({ pesoNfKg: 10500, justificativa: '   ' }),
        UnprocessableEntityException,
        'JUSTIFICATIVA_OBRIGATORIA',
      );
      await esperarSoOBloqueio();
    });

    it('com justificativa, registra a correção e a caçamba continua bloqueada', async () => {
      await bloquear();
      const r = await corrigir({ pesoNfKg: 10500, justificativa: 'Subcontratada ainda vai reemitir a NF' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'CORRECAO_NF',
        pesoNfKg: '10500.00',
        divergenciaPercentual: '4.76',
        justificativa: 'Subcontratada ainda vai reemitir a NF',
      });
      expect(r.cacamba.bloqueada).toBe(true);
      expect(r.avisos).toEqual([
        {
          codigo: 'CACAMBA_CONTINUA_BLOQUEADA',
          mensagem: 'A divergência é de 4,76%, ainda acima da tolerância de 4,00%: a caçamba R010 continua bloqueada.',
        },
      ]);
      expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({ bloqueada: true, versaoBackend: 3 });
      expect(await totalMovimentacoes()).toBe(2);
    });

    it('corrigir só o número não muda a divergência: continua bloqueada, com justificativa', async () => {
      await bloquear();
      await esperarErro(
        corrigir({ pesoNfKg: undefined, numeroNf: 'NF-1002' }),
        UnprocessableEntityException,
        'JUSTIFICATIVA_OBRIGATORIA',
      );

      const r = await corrigir({ pesoNfKg: undefined, numeroNf: 'NF-1002', justificativa: 'Número digitado errado' });
      expect(r.movimentacao).toMatchObject({
        numeroNf: 'NF-1002',
        pesoNfKg: '10000.00', // o peso continua o da NF atual
        divergenciaPercentual: '10.00',
      });
      expect(r.cacamba.bloqueada).toBe(true);
    });

    it('as correções seguintes partem da NF vigente, não da original', async () => {
      await bloquear();
      await corrigir({ numeroNf: 'NF-1002', pesoNfKg: 10500, justificativa: 'NF reemitida' });
      const r = await corrigir({ pesoNfKg: 10700 });

      expect(r.movimentacao).toMatchObject({
        numeroNf: 'NF-1002',
        pesoNfKg: '10700.00',
        divergenciaPercentual: '2.80',
      });
      expect(r.cacamba.bloqueada).toBe(false);
      expect(await totalMovimentacoes()).toBe(3);
      expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({ bloqueada: false, versaoBackend: 4 });
    });

    it('a "sem alteração" é medida contra a NF vigente, não contra a do retorno', async () => {
      await bloquear();
      await corrigir({ pesoNfKg: 10500, justificativa: 'NF reemitida' });
      await esperarErro(
        corrigir({ pesoNfKg: 10500, justificativa: 'de novo' }),
        UnprocessableEntityException,
        'CORRECAO_SEM_ALTERACAO',
      );
      const r = await corrigir({ pesoNfKg: 10000, justificativa: 'voltou ao valor original' });
      expect(r.movimentacao.pesoNfKg).toBe('10000.00');
    });
  });

  describe('quando algo não permite a correção', () => {
    it('caçamba inexistente → 404', async () => {
      await esperarErro(corrigir({ cacambaId: 9999 }), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
    });

    it('caçamba que não está bloqueada → 409', async () => {
      const c0 = c.cacambas;
      for (const id of [c0.r1.id, c0.naSub.id, c0.cheia.id, c0.coletada.id, c0.fixa.id]) {
        await esperarErro(corrigir({ cacambaId: id }), ConflictException, 'CACAMBA_NAO_ESTA_BLOQUEADA');
      }
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('a mesma caçamba corrigida duas vezes depois de liberada: a segunda é recusada → 409', async () => {
      await bloquear();
      await corrigir();
      await esperarErro(corrigir({ pesoNfKg: 10900 }), ConflictException, 'CACAMBA_NAO_ESTA_BLOQUEADA');
      expect(await totalMovimentacoes()).toBe(2);
    });

    it('caçamba bloqueada sem nenhum retorno registrado (dado inconsistente) → 409', async () => {
      await banco.db.update(cacambas).set({ bloqueada: true }).where(eq(cacambas.id, c.cacambas.cheia.id)); // cheia para venda, no pátio de cheias, sem histórico
      await esperarErro(
        corrigir({ cacambaId: c.cacambas.cheia.id }),
        ConflictException,
        'CACAMBA_BLOQUEADA_SEM_RETORNO',
      );
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('sem número nem peso, ou com os mesmos valores que já valem → 422', async () => {
      await bloquear();
      await esperarErro(corrigir({ pesoNfKg: undefined }), UnprocessableEntityException, 'CORRECAO_SEM_ALTERACAO');
      await esperarErro(corrigir({ pesoNfKg: 10000 }), UnprocessableEntityException, 'CORRECAO_SEM_ALTERACAO');
      await esperarErro(
        corrigir({ pesoNfKg: undefined, numeroNf: 'NF-1001' }),
        UnprocessableEntityException,
        'CORRECAO_SEM_ALTERACAO',
      );
      await esperarSoOBloqueio();
    });

    it('data no futuro → 422', async () => {
      await bloquear();
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await esperarErro(corrigir({ dataHora: amanha }), UnprocessableEntityException, 'DATA_NO_FUTURO');
      await esperarSoOBloqueio();
    });

    it('data anterior à última movimentação da caçamba → 422', async () => {
      await bloquear();
      await esperarErro(
        corrigir({ dataHora: '2020-01-01T00:00:00.000Z' }),
        UnprocessableEntityException,
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
      );
      await esperarSoOBloqueio();
    });

    it('uma recusa não deixa rastro: nada é gravado e a caçamba fica como estava', async () => {
      await bloquear();
      await esperarErro(corrigir({ pesoNfKg: 10500 }), UnprocessableEntityException, 'JUSTIFICATIVA_OBRIGATORIA');
      await esperarSoOBloqueio();
    });

    it('uma falha ao atualizar a caçamba desfaz a movimentação que já tinha sido inserida', async () => {
      await bloquear();
      await banco.pool.query(`
        CREATE OR REPLACE FUNCTION teste_falha_update_cacamba() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'falha simulada no update'; END;
        $$ LANGUAGE plpgsql`);
      await banco.pool.query(`
        CREATE TRIGGER teste_falha BEFORE UPDATE ON cacambas
        FOR EACH ROW EXECUTE FUNCTION teste_falha_update_cacamba()`);
      try {
        const erro = await corrigir().then(
          () => null,
          (e: unknown) => e,
        );
        expect(String((erro as Error | null)?.cause)).toContain('falha simulada');
      } finally {
        await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
        await banco.pool.query('DROP FUNCTION IF EXISTS teste_falha_update_cacamba()');
      }

      await esperarSoOBloqueio();
    });

    it('um usuário inexistente é recusado pelo banco e não deixa rastro', async () => {
      await bloquear();
      await expect(
        service.registrarCorrecaoNf({ cacambaId: c.cacambas.naSub.id, pesoNfKg: 10800 }, 99999),
      ).rejects.toThrow();
      await esperarSoOBloqueio();
    });
  });

  describe('lançamentos ao mesmo tempo', () => {
    it('só um vence quando vários tentam corrigir a mesma caçamba', async () => {
      await bloquear();
      const resultados = await Promise.allSettled(Array.from({ length: 6 }, () => corrigir()));

      const vencedores = resultados.filter((r) => r.status === 'fulfilled');
      const recusados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(vencedores).toHaveLength(1);
      expect(recusados).toHaveLength(5);
      for (const r of recusados) {
        expect(r.reason).toBeInstanceOf(ConflictException);
        expect((r.reason as HttpException).getResponse()).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_BLOQUEADA' });
      }
      expect(await totalMovimentacoes()).toBe(2); // o retorno e uma só correção
      expect((await lerCacamba(c.cacambas.naSub.id)).versaoBackend).toBe(3);
    });

    it('caçambas diferentes não se atrapalham', async () => {
      await bloquear();
      const outra = await novaCacamba();
      await bloquear({ cacambaId: outra.id });

      await Promise.all([corrigir(), corrigir({ cacambaId: outra.id })]);
      expect(await totalMovimentacoes()).toBe(4);
      expect((await lerCacamba(outra.id)).bloqueada).toBe(false);
    });
  });
});
