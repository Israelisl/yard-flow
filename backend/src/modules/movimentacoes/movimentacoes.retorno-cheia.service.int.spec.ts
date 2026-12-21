import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, locais, materiais, movimentacoes } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { RetornoCheiaDto } from './dto/retorno-cheia.dto';
import { MovimentacoesService } from './movimentacoes.service';

/** Espera que a promessa falhe com a exceção e o código de negócio indicados. */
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

describe('MovimentacoesService — retorno cheia (banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let service: MovimentacoesService;
  let c: Cenario;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    service = criarMovimentacoesService(banco.db);
  });
  beforeEach(async () => {
    // sobra do teste de falha simulada, caso uma execução anterior tenha sido interrompida no meio
    await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
    await banco.limpar();
    c = await criarCenario(banco.db);
  });
  afterAll(() => banco.encerrar());

  /**
   * Por padrão, a R010 (em enchimento na subcontratada 1, tara 2.430 kg) volta com 12.430 kg brutos:
   * líquido de 10.000 kg, igual ao da NF, e vai para o pátio de cheias.
   */
  const retorno = (mudancas: Partial<RetornoCheiaDto> = {}): RetornoCheiaDto => ({
    cacambaId: c.cacambas.naSub.id,
    pesoBrutoKg: 12430,
    numeroNf: 'NF-1001',
    pesoNfKg: 10000,
    localDestinoId: c.locais.cheias.id,
    ...mudancas,
  });
  const registrar = (mudancas: Partial<RetornoCheiaDto> = {}, servico = service) =>
    servico.registrarRetornoCheia(retorno(mudancas), c.usuario.id);

  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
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
  const esperarSemMudancas = async () => {
    expect(await totalMovimentacoes()).toBe(0);
    expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({
      statusCarga: 'EM_ENCHIMENTO',
      localId: null,
      subcontratadaId: c.subcontratadas.sub1.id,
      materialAtualId: c.materiais.material1.id,
      bloqueada: false,
      versaoBackend: 1,
    });
  };

  describe('quando o retorno está dentro da tolerância', () => {
    it('grava a pesagem e a NF e leva a caçamba cheia para o local escolhido', async () => {
      const r = await registrar({ motorista: 'José da Silva', observacao: 'Chegou às 8h' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'RETORNO_CHEIA',
        cacamba: { id: c.cacambas.naSub.id, numero: 'R010' },
        localOrigem: null,
        localDestino: { nome: 'Pátio Cheias' },
        subcontratada: { nome: 'Subcontratada 1' },
        material: { nome: 'Material 1' },
        usuario: { id: c.usuario.id },
        motorista: 'José da Silva',
        observacao: 'Chegou às 8h',
        taraKg: '2430.00',
        pesoBrutoKg: '12430.00',
        pesoLiquidoKg: '10000.00',
        numeroNf: 'NF-1001',
        pesoNfKg: '10000.00',
        divergenciaPercentual: '0.00',
        justificativa: null,
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'CHEIA_P_VENDA',
        bloqueada: false,
        local: { nome: 'Pátio Cheias' },
        subcontratada: null,
        materialAtual: { nome: 'Material 1' },
      });
      expect(r.avisos).toEqual([]);

      expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({
        localId: c.locais.cheias.id,
        subcontratadaId: null,
        statusCarga: 'CHEIA_P_VENDA',
        materialAtualId: c.materiais.material1.id,
        bloqueada: false,
        versaoBackend: 2,
      });
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('calcula o líquido e a divergência, para mais ou para menos', async () => {
      const acima = await registrar({ pesoBrutoKg: 12680 }); // líquido 10.250
      expect(acima.movimentacao).toMatchObject({ pesoLiquidoKg: '10250.00', divergenciaPercentual: '2.50' });

      const abaixo = await registrar({ cacambaId: (await novaCacamba()).id, pesoBrutoKg: 12180 }); // líquido 9.750
      expect(abaixo.movimentacao).toMatchObject({ pesoLiquidoKg: '9750.00', divergenciaPercentual: '2.50' });
    });

    it('4,00% exatos ainda passam; 4,01% já bloqueiam', async () => {
      const limite = await registrar({ pesoBrutoKg: 12830 }); // líquido 10.400
      expect(limite.movimentacao.divergenciaPercentual).toBe('4.00');
      expect(limite.cacamba.bloqueada).toBe(false);

      const acima = await registrar({
        cacambaId: (await novaCacamba()).id,
        pesoBrutoKg: 12831,
        justificativa: 'Chuva na carga',
      });
      expect(acima.movimentacao.divergenciaPercentual).toBe('4.01');
      expect(acima.cacamba.bloqueada).toBe(true);
    });

    it('usa a tara cadastrada, ou a informada para a pesagem sem mexer no cadastro', async () => {
      const padrao = await registrar();
      expect(padrao.movimentacao.taraKg).toBe('2430.00');

      const outra = await novaCacamba();
      const ajustada = await registrar({ cacambaId: outra.id, taraKg: 3000, pesoBrutoKg: 13000 });
      expect(ajustada.movimentacao).toMatchObject({ taraKg: '3000.00', pesoLiquidoKg: '10000.00' });
      expect((await lerCacamba(outra.id)).taraPadraoKg).toBe('2430.00');
    });

    it('aceita local misto como destino', async () => {
      const r = await registrar({ localDestinoId: c.locais.misto.id });
      expect(r.cacamba.local).toMatchObject({ nome: 'Pátio Misto' });
    });

    it('grava a data informada e a usa como data de atualização da caçamba', async () => {
      const dataHora = '2026-10-30T11:00:00.000Z';
      const r = await registrar({ dataHora });

      expect(r.movimentacao.dataHora.toISOString()).toBe(dataHora);
      expect((await lerCacamba(c.cacambas.naSub.id)).dataAtualizacao.toISOString()).toBe(dataHora);
    });

    it('grava a justificativa mesmo quando ela não era necessária', async () => {
      const r = await registrar({ justificativa: 'Conferido na balança' });
      expect(r.movimentacao.justificativa).toBe('Conferido na balança');
      expect(r.cacamba.bloqueada).toBe(false);
    });

    it('trata null como "não informado" na tara, no material, na data, no motorista, na justificativa e na observação', async () => {
      // a validação da API deixa o null passar nos campos opcionais; o service não pode quebrar com ele
      const corpo = {
        ...retorno(),
        taraKg: null,
        materialId: null,
        dataHora: null,
        motorista: null,
        justificativa: null,
        observacao: null,
      };
      const r = await service.registrarRetornoCheia(corpo as unknown as RetornoCheiaDto, c.usuario.id);

      expect(r.movimentacao).toMatchObject({
        taraKg: '2430.00',
        material: { nome: 'Material 1' },
        motorista: null,
        justificativa: null,
        observacao: null,
      });
      expect(Math.abs(Date.now() - r.movimentacao.dataHora.getTime())).toBeLessThan(60_000);
    });

    it('completa o ciclo: saída vazia e, depois, o retorno cheia com o material da saída', async () => {
      const saida = await service.registrarSaidaVazia(
        {
          cacambaId: c.cacambas.r1.id,
          subcontratadaId: c.subcontratadas.sub2.id,
          materialId: c.materiais.materialRollOn.id,
        },
        c.usuario.id,
      );
      expect(saida.cacamba.statusCarga).toBe('EM_ENCHIMENTO');

      // tara de 2.400 kg: líquido de 8.000 kg
      const volta = await registrar({ cacambaId: c.cacambas.r1.id, pesoBrutoKg: 10400, pesoNfKg: 8000 });
      expect(volta.movimentacao).toMatchObject({
        subcontratada: { nome: 'Subcontratada 2' },
        material: { nome: 'Material Só Roll-on' },
        pesoLiquidoKg: '8000.00',
      });
      expect(volta.cacamba).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', subcontratada: null });
      expect((await lerCacamba(c.cacambas.r1.id)).versaoBackend).toBe(3);
    });
  });

  describe('quando a divergência passa da tolerância', () => {
    const acima = { pesoBrutoKg: 13000 }; // líquido 10.570 → 5,70% sobre a NF de 10.000

    it('exige justificativa e não grava nada sem ela', async () => {
      await esperarErro(registrar(acima), UnprocessableEntityException, 'JUSTIFICATIVA_OBRIGATORIA');
      await esperarSemMudancas();
    });

    it('com justificativa, bloqueia a caçamba e a manda para o único local misto, se nenhum for escolhido', async () => {
      const r = await registrar({
        ...acima,
        localDestinoId: undefined,
        justificativa: 'NF da subcontratada com peso errado',
      });

      expect(r.movimentacao).toMatchObject({
        pesoLiquidoKg: '10570.00',
        divergenciaPercentual: '5.70',
        justificativa: 'NF da subcontratada com peso errado',
        localDestino: { nome: 'Pátio Misto' },
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'CHEIA_P_VENDA',
        bloqueada: true,
        local: { nome: 'Pátio Misto' },
      });
      expect(r.avisos.map((a) => a.codigo)).toEqual(['CACAMBA_BLOQUEADA']);
      expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({ bloqueada: true, statusCarga: 'CHEIA_P_VENDA' });
    });

    it('o operador pode escolher outro local para a caçamba bloqueada', async () => {
      const r = await registrar({ ...acima, justificativa: 'NF errada', localDestinoId: c.locais.cheias.id });
      expect(r.cacamba).toMatchObject({ bloqueada: true, local: { nome: 'Pátio Cheias' } });
    });

    it('divergência para menos (líquido menor que o da NF) também bloqueia', async () => {
      const r = await registrar({ pesoBrutoKg: 11930, justificativa: 'Perdeu carga no caminho' }); // 9.500
      expect(r.movimentacao.divergenciaPercentual).toBe('5.00');
      expect(r.cacamba.bloqueada).toBe(true);
    });

    it('sem local e com mais de um local misto, exige que o operador escolha', async () => {
      await banco.db.insert(locais).values({ tenantId: c.empresa.id, nome: 'Misto 2', funcao: 'MISTO' });
      await esperarErro(
        registrar({ ...acima, justificativa: 'NF errada', localDestinoId: undefined }),
        UnprocessableEntityException,
        'LOCAL_DESTINO_OBRIGATORIO',
      );
      await esperarSemMudancas();
    });

    it('sem local e sem nenhum local misto ativo, exige que o operador escolha', async () => {
      await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.misto.id));
      await esperarErro(
        registrar({ ...acima, justificativa: 'NF errada', localDestinoId: undefined }),
        UnprocessableEntityException,
        'LOCAL_DESTINO_OBRIGATORIO',
      );
      await esperarSemMudancas();
    });

    it('a tolerância vem da configuração do sistema', async () => {
      // 5,70% está acima dos 4% padrão, mas dentro de 10%
      const folgado = criarMovimentacoesService(banco.db, 10);
      const dentro = await registrar(acima, folgado);
      expect(dentro.cacamba.bloqueada).toBe(false);

      // com tolerância zero, qualquer diferença que apareça nas 2 casas bloqueia
      const rigido = criarMovimentacoesService(banco.db, 0);
      const outra = await novaCacamba();
      await esperarErro(
        registrar({ cacambaId: outra.id, pesoBrutoKg: 12431 }, rigido),
        UnprocessableEntityException,
        'JUSTIFICATIVA_OBRIGATORIA',
      );
    });
  });

  describe('o local de destino', () => {
    it('dentro da tolerância é obrigatório, mesmo havendo um único local misto', async () => {
      await esperarErro(
        registrar({ localDestinoId: undefined }),
        UnprocessableEntityException,
        'LOCAL_DESTINO_OBRIGATORIO',
      );
      const comNulo = { ...retorno(), localDestinoId: null } as unknown as RetornoCheiaDto;
      await esperarErro(
        service.registrarRetornoCheia(comNulo, c.usuario.id),
        UnprocessableEntityException,
        'LOCAL_DESTINO_OBRIGATORIO',
      );
      await esperarSemMudancas();
    });

    it('local inexistente → 422', async () => {
      await esperarErro(registrar({ localDestinoId: 9999 }), UnprocessableEntityException, 'LOCAL_NAO_ENCONTRADO');
      await esperarSemMudancas();
    });

    it('local inativo → 422', async () => {
      await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.cheias.id));
      await esperarErro(registrar(), UnprocessableEntityException, 'LOCAL_INATIVO');
      await esperarSemMudancas();
    });

    it('local que não recebe caçamba cheia (vazias, fixas, fora de operação) → 422', async () => {
      for (const local of [c.locais.vazias, c.locais.fixas, c.locais.fora]) {
        await esperarErro(
          registrar({ localDestinoId: local.id }),
          UnprocessableEntityException,
          'LOCAL_NAO_RECEBE_CHEIA',
        );
      }
      await esperarSemMudancas();
    });
  });

  describe('o material', () => {
    it('material diferente do da saída é aceito: a caçamba passa a ter o novo, com aviso', async () => {
      const r = await registrar({ materialId: c.materiais.material1Contaminado.id });

      expect(r.movimentacao.material).toMatchObject({ nome: 'Material 1 Contaminado' });
      expect(r.cacamba.materialAtual).toMatchObject({ nome: 'Material 1 Contaminado' });
      expect(r.avisos).toEqual([
        {
          codigo: 'MATERIAL_DIFERENTE_DA_SAIDA',
          mensagem: 'A caçamba saiu com Material 1 e voltou com Material 1 Contaminado.',
        },
      ]);
      expect((await lerCacamba(c.cacambas.naSub.id)).materialAtualId).toBe(c.materiais.material1Contaminado.id);
    });

    it('informar o mesmo material da saída não gera aviso', async () => {
      const r = await registrar({ materialId: c.materiais.material1.id });
      expect(r.avisos).toEqual([]);
    });

    it('o material novo passa pelas mesmas conferências da saída → 422', async () => {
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
      await esperarErro(
        registrar({ materialId: c.materiais.material3.id }),
        UnprocessableEntityException,
        'MATERIAL_DE_OUTRO_PROPRIETARIO',
      );
      const poli = await novaCacamba({ numero: 'P010', tipoRecipiente: 'POLI_ECOLOGICA', taraPadraoKg: '950.00' });
      await esperarErro(
        registrar({ cacambaId: poli.id, pesoBrutoKg: 10950, materialId: c.materiais.materialRollOn.id }),
        UnprocessableEntityException,
        'MATERIAL_SO_ROLL_ON',
      );
      await esperarSemMudancas();
    });

    it('material inexistente → 422', async () => {
      await esperarErro(registrar({ materialId: 9999 }), UnprocessableEntityException, 'MATERIAL_NAO_ENCONTRADO');
      await esperarSemMudancas();
    });

    it('o material da saída não trava o retorno, mesmo que tenha sido desativado depois', async () => {
      await banco.db.update(materiais).set({ ativo: false }).where(eq(materiais.id, c.materiais.material1.id));
      const r = await registrar();
      expect(r.cacamba.statusCarga).toBe('CHEIA_P_VENDA');
      expect(r.avisos).toEqual([]);
    });

    describe('caçamba sem material (veio da importação)', () => {
      it('sem informar o material → 422 pedindo o material', async () => {
        const semMaterial = await novaCacamba({ materialAtualId: null });
        await esperarErro(
          registrar({ cacambaId: semMaterial.id }),
          UnprocessableEntityException,
          'MATERIAL_OBRIGATORIO',
        );
        expect(await totalMovimentacoes()).toBe(0);
        expect((await lerCacamba(semMaterial.id)).statusCarga).toBe('EM_ENCHIMENTO');
      });

      it('informando o material, o retorno é aceito, sem aviso, e a caçamba fica com ele', async () => {
        const semMaterial = await novaCacamba({ materialAtualId: null });
        const r = await registrar({ cacambaId: semMaterial.id, materialId: c.materiais.material1.id });

        expect(r.movimentacao.material).toMatchObject({ nome: 'Material 1' });
        expect(r.cacamba.materialAtual).toMatchObject({ nome: 'Material 1' });
        expect(r.avisos).toEqual([]);
      });

      it('o material informado também é conferido', async () => {
        const semMaterial = await novaCacamba({ materialAtualId: null });
        await esperarErro(
          registrar({ cacambaId: semMaterial.id, materialId: c.materiais.materialInativo.id }),
          UnprocessableEntityException,
          'MATERIAL_INATIVO',
        );
      });
    });
  });

  describe('quando algo não permite o retorno', () => {
    it('caçamba inexistente → 404', async () => {
      await esperarErro(registrar({ cacambaId: 9999 }), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
    });

    it('caçamba que não está em subcontratada → 409', async () => {
      for (const id of [c.cacambas.r1.id, c.cacambas.cheia.id, c.cacambas.coletada.id, c.cacambas.fixa.id]) {
        await esperarErro(registrar({ cacambaId: id }), ConflictException, 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA');
      }
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('caçamba na subcontratada que não consta em enchimento (dado inconsistente) → 409', async () => {
      await banco.db.update(cacambas).set({ statusCarga: 'VAZIA' }).where(eq(cacambas.id, c.cacambas.naSub.id));
      await esperarErro(registrar(), ConflictException, 'CACAMBA_NAO_ESTA_EM_ENCHIMENTO');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('o mesmo retorno lançado duas vezes: a segunda é recusada → 409', async () => {
      await registrar();
      await esperarErro(registrar(), ConflictException, 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA');
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('peso bruto que não passa da tara → 422', async () => {
      await esperarErro(registrar({ pesoBrutoKg: 2430 }), UnprocessableEntityException, 'PESO_LIQUIDO_INVALIDO');
      await esperarErro(registrar({ pesoBrutoKg: 2000 }), UnprocessableEntityException, 'PESO_LIQUIDO_INVALIDO');
      await esperarSemMudancas();
    });

    it('data no futuro → 422', async () => {
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await esperarErro(registrar({ dataHora: amanha }), UnprocessableEntityException, 'DATA_NO_FUTURO');
      await esperarSemMudancas();
    });

    it('data anterior à última movimentação da caçamba → 422', async () => {
      await banco.db.insert(movimentacoes).values({
        tenantId: c.empresa.id,
        tipoOperacao: 'SAIDA_VAZIA',
        cacambaId: c.cacambas.naSub.id,
        usuarioId: c.usuario.id,
        taraKg: '2430.00',
        dataHora: new Date('2026-10-31T12:00:00Z'),
      });
      await esperarErro(
        registrar({ dataHora: '2026-10-31T10:00:00.000Z' }),
        UnprocessableEntityException,
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
      );
      // depois dela, pode
      await registrar({ dataHora: '2026-10-31T13:00:00.000Z' });
    });

    it('uma recusa não deixa rastro: nada é gravado e a caçamba fica como estava', async () => {
      await esperarErro(
        registrar({ materialId: c.materiais.materialInativo.id }),
        UnprocessableEntityException,
        'MATERIAL_INATIVO',
      );
      await esperarSemMudancas();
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
        // o Drizzle embrulha o erro do Postgres; a causa original fica em `cause`
        expect(String((erro as Error | null)?.cause)).toContain('falha simulada');
      } finally {
        await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
        await banco.pool.query('DROP FUNCTION IF EXISTS teste_falha_update_cacamba()');
      }

      await esperarSemMudancas();
    });

    it('um usuário inexistente é recusado pelo banco e não deixa rastro', async () => {
      await expect(service.registrarRetornoCheia(retorno(), 99999)).rejects.toThrow();
      await esperarSemMudancas();
    });
  });

  describe('lançamentos ao mesmo tempo', () => {
    it('só um vence quando vários tentam registrar o retorno da mesma caçamba', async () => {
      const resultados = await Promise.allSettled(Array.from({ length: 6 }, () => registrar()));

      const vencedores = resultados.filter((r) => r.status === 'fulfilled');
      const recusados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(vencedores).toHaveLength(1);
      expect(recusados).toHaveLength(5);
      for (const r of recusados) {
        expect(r.reason).toBeInstanceOf(ConflictException);
        expect((r.reason as HttpException).getResponse()).toMatchObject({
          codigo: 'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA',
        });
      }
      expect(await totalMovimentacoes()).toBe(1);
      expect((await lerCacamba(c.cacambas.naSub.id)).versaoBackend).toBe(2);
    });

    it('caçambas diferentes não se atrapalham', async () => {
      const outra = await novaCacamba();
      await Promise.all([registrar(), registrar({ cacambaId: outra.id })]);
      expect(await totalMovimentacoes()).toBe(2);
    });
  });
});
