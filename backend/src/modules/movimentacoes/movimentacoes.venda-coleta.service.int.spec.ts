import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, locais, materiais, movimentacoes } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { CorrecaoNfDto } from './dto/correcao-nf.dto';
import { VendaColetaDto } from './dto/venda-coleta.dto';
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

describe('MovimentacoesService — venda/coleta (banco de testes)', () => {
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

  const vender = (mudancas: Partial<VendaColetaDto> = {}, servico = service) =>
    servico.registrarVendaColeta(
      {
        cacambaId: c.cacambas.cheia.id,
        materialId: c.materiais.material1.id,
        pesoBrutoKg: 12410,
        numeroNf: 'NF-9001',
        ...mudancas,
      },
      c.usuario.id,
    );

  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const lerMovimentacoes = async () => banco.db.select().from(movimentacoes);
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;
  /** Uma caçamba a mais, por padrão cheia para venda no pátio de cheias com o Material Só Roll-on. */
  const novaCacamba = async (mudancas: Partial<typeof cacambas.$inferInsert> = {}) => {
    const [nova] = await banco.db
      .insert(cacambas)
      .values({
        tenantId: c.empresa.id,
        numero: 'X001',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        proprietarioId: c.transportadoras.A.id,
        taraPadraoKg: '2400.00',
        statusCarga: 'CHEIA_P_VENDA',
        localId: c.locais.cheias.id,
        materialAtualId: c.materiais.materialRollOn.id,
        ...mudancas,
      })
      .returning();
    return nova;
  };
  const esperarIntacta = async () => {
    expect(await totalMovimentacoes()).toBe(0);
    expect(await lerCacamba(c.cacambas.cheia.id)).toMatchObject({
      statusCarga: 'CHEIA_P_VENDA',
      localId: c.locais.cheias.id,
      materialAtualId: c.materiais.material1.id,
      bloqueada: false,
      versaoBackend: 1,
    });
  };

  describe('venda de uma caçamba cheia', () => {
    it('grava a venda, tira o material e leva a caçamba para fora de operação', async () => {
      const r = await vender({ motorista: 'José da Silva', observacao: 'Óleo escorrido' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'VENDA_COLETA',
        cacamba: { id: c.cacambas.cheia.id, numero: 'R020' },
        localOrigem: { nome: 'Pátio Cheias' },
        localDestino: { nome: 'Fora de Operação' },
        subcontratada: null,
        material: { nome: 'Material 1 Contaminado' }, // o nome de venda
        usuario: { id: c.usuario.id },
        motorista: 'José da Silva',
        taraKg: '2410.00',
        pesoBrutoKg: '12410.00',
        pesoLiquidoKg: '10000.00',
        numeroNf: 'NF-9001',
        pesoNfKg: null, // a venda não tem peso de NF nem divergência
        divergenciaPercentual: null,
        justificativa: null,
        observacao: 'Óleo escorrido',
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'COLETADA',
        bloqueada: false,
        local: { nome: 'Fora de Operação' },
        subcontratada: null,
        materialAtual: null,
      });
      expect(r.avisos).toEqual([
        {
          codigo: 'MATERIAL_COM_NOME_DE_VENDA',
          mensagem:
            'O material Material 1 é vendido como Material 1 Contaminado: a venda ficou registrada com esse nome.',
        },
      ]);

      expect(await totalMovimentacoes()).toBe(1);
      expect(await lerCacamba(c.cacambas.cheia.id)).toMatchObject({
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
        subcontratadaId: null,
        materialAtualId: null,
        materialPadraoId: null, // o cadastro da caçamba não muda
        bloqueada: false,
        versaoBackend: 2,
      });
    });

    it('material sem nome de venda é registrado como é, sem nenhum aviso', async () => {
      const x = await novaCacamba();
      const r = await vender({ cacambaId: x.id, materialId: c.materiais.materialRollOn.id, pesoBrutoKg: 12400 });

      expect(r.movimentacao).toMatchObject({ material: { nome: 'Material Só Roll-on' }, pesoLiquidoKg: '10000.00' });
      expect(r.avisos).toEqual([]);
      expect((await lerMovimentacoes())[0].materialId).toBe(c.materiais.materialRollOn.id);
    });

    it('guarda a tara da viagem e o peso líquido calculado, sem mexer no cadastro', async () => {
      const r = await vender({ taraKg: 2400.5, pesoBrutoKg: 12400.55 });

      expect(r.movimentacao).toMatchObject({ taraKg: '2400.50', pesoBrutoKg: '12400.55', pesoLiquidoKg: '10000.05' });
      expect((await lerCacamba(c.cacambas.cheia.id)).taraPadraoKg).toBe('2410.00');
    });

    it('sem tara informada, grava a tara cadastrada, e mudar o cadastro depois não altera o histórico', async () => {
      await vender();
      await banco.db.update(cacambas).set({ taraPadraoKg: '3000.00' }).where(eq(cacambas.id, c.cacambas.cheia.id));
      expect((await lerMovimentacoes())[0]).toMatchObject({ taraKg: '2410.00', pesoLiquidoKg: '10000.00' });
    });

    it('sem data, vale o momento do lançamento; a caçamba é atualizada nesse instante', async () => {
      const agora = new Date('2026-11-02T14:00:00.000Z');
      await service.registrarVendaColeta(
        {
          cacambaId: c.cacambas.cheia.id,
          materialId: c.materiais.material1.id,
          pesoBrutoKg: 12410,
        },
        c.usuario.id,
        agora,
      );

      expect((await lerMovimentacoes())[0].dataHora).toEqual(agora);
      expect((await lerCacamba(c.cacambas.cheia.id)).dataAtualizacao).toEqual(agora);
    });

    it('com data informada, vale essa data, e não a do lançamento', async () => {
      await vender({ dataHora: '2026-11-01T10:00:00-03:00' });

      const esperada = new Date('2026-11-01T13:00:00.000Z');
      expect((await lerMovimentacoes())[0].dataHora).toEqual(esperada);
      expect((await lerCacamba(c.cacambas.cheia.id)).dataAtualizacao).toEqual(esperada);
    });

    it('null nos campos opcionais vale como "não informado"', async () => {
      const r = await vender({
        taraKg: null,
        numeroNf: null,
        localDestinoId: null,
        motorista: null,
        dataHora: null,
        observacao: null,
      } as unknown as Partial<VendaColetaDto>);

      expect(r.movimentacao).toMatchObject({
        taraKg: '2410.00',
        numeroNf: null,
        motorista: null,
        observacao: null,
        localDestino: { nome: 'Fora de Operação' },
      });
    });
  });

  describe('venda de uma caçamba de giro vazia que encheu no pátio', () => {
    it('a pesagem confirma a carga: vira coletada, sem material', async () => {
      const r = await vender({ cacambaId: c.cacambas.r1.id, pesoBrutoKg: 12400 });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'VENDA_COLETA',
        localOrigem: { nome: 'Pátio Vazias' },
        localDestino: { nome: 'Fora de Operação' },
        taraKg: '2400.00',
        pesoLiquidoKg: '10000.00',
      });
      expect(r.cacamba).toMatchObject({ statusCarga: 'COLETADA', materialAtual: null });
      expect(r.avisos.map((a) => a.codigo)).toEqual(['MATERIAL_COM_NOME_DE_VENDA']);
    });

    it('sem carga na balança (líquido zero), recusa e explica que a vazia precisa de carga', async () => {
      const promessa = vender({ cacambaId: c.cacambas.r1.id, pesoBrutoKg: 2400 });
      await esperarErro(promessa, UnprocessableEntityException, 'PESO_LIQUIDO_INVALIDO');
      expect(await totalMovimentacoes()).toBe(0);
      expect(await lerCacamba(c.cacambas.r1.id)).toMatchObject({ statusCarga: 'VAZIA', versaoBackend: 1 });
    });

    it('a vazia somente-fixa não é vendida (422)', async () => {
      const fixaVazia = await novaCacamba({
        perfilUso: 'SOMENTE_FIXA',
        statusCarga: 'VAZIA',
        localId: c.locais.vazias.id,
        materialAtualId: null,
      });
      await esperarErro(vender({ cacambaId: fixaVazia.id }), UnprocessableEntityException, 'CACAMBA_SOMENTE_FIXA');
      expect(await totalMovimentacoes()).toBe(0);
    });
  });

  describe('venda da caçamba fixa em enchimento na baia (a troca de fixas coleta a cheia)', () => {
    it('a pesagem confirma a carga: vira coletada, sai da baia e fica sem material', async () => {
      const r = await vender({ cacambaId: c.cacambas.fixa.id, pesoBrutoKg: 12390 });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'VENDA_COLETA',
        cacamba: { numero: 'RF01' },
        localOrigem: { nome: 'Pátio Fixas' },
        localDestino: { nome: 'Fora de Operação' },
        subcontratada: null,
        taraKg: '2390.00',
        pesoLiquidoKg: '10000.00',
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'COLETADA',
        local: { nome: 'Fora de Operação' },
        materialAtual: null,
      });
      expect(r.avisos.map((a) => a.codigo)).toEqual(['MATERIAL_COM_NOME_DE_VENDA']);
      expect(await lerCacamba(c.cacambas.fixa.id)).toMatchObject({
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
        materialAtualId: null,
        bloqueada: false,
        versaoBackend: 2,
      });
    });

    it('sem carga na balança, recusa e a caçamba continua na baia', async () => {
      await esperarErro(
        vender({ cacambaId: c.cacambas.fixa.id, pesoBrutoKg: 2390 }),
        UnprocessableEntityException,
        'PESO_LIQUIDO_INVALIDO',
      );
      expect(await totalMovimentacoes()).toBe(0);
      expect(await lerCacamba(c.cacambas.fixa.id)).toMatchObject({
        statusCarga: 'EM_ENCHIMENTO',
        localId: c.locais.fixas.id,
        materialAtualId: c.materiais.material1.id,
        versaoBackend: 1,
      });
    });
  });

  describe('a NF da venda', () => {
    it('sem o número, a venda é aceita, fica sem NF e avisa que a NF está pendente', async () => {
      const r = await vender({ numeroNf: undefined });

      expect(r.movimentacao).toMatchObject({ tipoOperacao: 'VENDA_COLETA', numeroNf: null });
      expect(r.avisos.map((a) => a.codigo)).toEqual(['MATERIAL_COM_NOME_DE_VENDA', 'NF_PENDENTE']);
      expect((await lerMovimentacoes())[0].numeroNf).toBeNull();
    });
  });

  describe('o material', () => {
    it('material que a caçamba já leva não é conferido de novo', async () => {
      // inativado depois da saída: a venda de uma caçamba cheia não pode ficar presa por isso
      await banco.db.update(materiais).set({ ativo: false }).where(eq(materiais.id, c.materiais.material1.id));
      const r = await vender();
      expect(r.cacamba.statusCarga).toBe('COLETADA');
    });

    it('material diferente do da caçamba é aceito e avisado', async () => {
      const r = await vender({ materialId: c.materiais.materialRollOn.id });

      expect(r.movimentacao).toMatchObject({ material: { nome: 'Material Só Roll-on' } });
      expect(r.avisos).toEqual([
        {
          codigo: 'MATERIAL_DIFERENTE_DO_DA_CACAMBA',
          mensagem: 'A caçamba R020 estava com Material 1 e a venda informa Material Só Roll-on.',
        },
      ]);
    });

    it('material inexistente → 422', async () => {
      await esperarErro(vender({ materialId: 99999 }), UnprocessableEntityException, 'MATERIAL_NAO_ENCONTRADO');
      await esperarIntacta();
    });

    it.each([
      ['inativo', () => c.materiais.materialInativo.id, 'MATERIAL_INATIVO'],
      ['de compradora inativa', () => c.materiais.materialDeCompradoraInativa.id, 'COMPRADORA_INATIVA'],
      ['de outro proprietário', () => c.materiais.material3.id, 'MATERIAL_DE_OUTRO_PROPRIETARIO'],
    ])('material escolhido %s → 422', async (_nome, id, codigo) => {
      await esperarErro(vender({ materialId: id() }), UnprocessableEntityException, codigo);
      await esperarIntacta();
    });

    it('material só de roll-on em caçamba poli → 422', async () => {
      const poli = await novaCacamba({
        tipoRecipiente: 'POLI_ECOLOGICA',
        materialAtualId: c.materiais.material1.id,
        taraPadraoKg: '950.00',
      });
      await esperarErro(
        vender({ cacambaId: poli.id, materialId: c.materiais.materialRollOn.id, pesoBrutoKg: 10950 }),
        UnprocessableEntityException,
        'MATERIAL_SO_ROLL_ON',
      );
      expect(await totalMovimentacoes()).toBe(0);
    });
  });

  describe('o local de destino', () => {
    it('com um local fora de operação informado, a caçamba vai para ele', async () => {
      const [saida] = await banco.db
        .insert(locais)
        .values({ tenantId: c.empresa.id, nome: 'Saída', funcao: 'FORA_OPERACAO' })
        .returning();
      const r = await vender({ localDestinoId: saida.id });

      expect(r.cacamba).toMatchObject({ local: { nome: 'Saída' } });
      expect(r.movimentacao).toMatchObject({ localDestino: { nome: 'Saída' } });
    });

    it('sem local, ignora o local fora de operação inativo e usa o único ativo', async () => {
      await banco.db
        .insert(locais)
        .values({ tenantId: c.empresa.id, nome: 'Antigo', funcao: 'FORA_OPERACAO', ativo: false });
      const r = await vender();
      expect(r.cacamba).toMatchObject({ local: { nome: 'Fora de Operação' } });
    });

    it('sem local e com mais de um fora de operação ativo → 422, e informando um deles funciona', async () => {
      const [saida] = await banco.db
        .insert(locais)
        .values({ tenantId: c.empresa.id, nome: 'Saída', funcao: 'FORA_OPERACAO' })
        .returning();
      await esperarErro(vender(), UnprocessableEntityException, 'LOCAL_DESTINO_OBRIGATORIO');
      await esperarIntacta();

      expect((await vender({ localDestinoId: saida.id })).cacamba.statusCarga).toBe('COLETADA');
    });

    it('sem local e sem nenhum fora de operação ativo → 422', async () => {
      await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.fora.id));
      await esperarErro(vender(), UnprocessableEntityException, 'LOCAL_DESTINO_OBRIGATORIO');
      await esperarIntacta();
    });

    it('local inexistente → 422', async () => {
      await esperarErro(vender({ localDestinoId: 99999 }), UnprocessableEntityException, 'LOCAL_NAO_ENCONTRADO');
      await esperarIntacta();
    });

    it('local inativo → 422', async () => {
      await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.fora.id));
      await esperarErro(vender({ localDestinoId: c.locais.fora.id }), UnprocessableEntityException, 'LOCAL_INATIVO');
      await esperarIntacta();
    });

    it.each([
      ['de cheias', () => c.locais.cheias.id],
      ['misto', () => c.locais.misto.id],
      ['de vazias', () => c.locais.vazias.id],
      ['de fixas', () => c.locais.fixas.id],
    ])('local %s não recebe caçamba coletada → 422', async (_nome, id) => {
      await esperarErro(vender({ localDestinoId: id() }), UnprocessableEntityException, 'LOCAL_NAO_RECEBE_COLETADA');
      await esperarIntacta();
    });
  });

  describe('quando a venda é recusada', () => {
    it('caçamba inexistente → 404', async () => {
      await esperarErro(vender({ cacambaId: 99999 }), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('caçamba ainda na subcontratada → 409', async () => {
      await esperarErro(
        vender({ cacambaId: c.cacambas.naSub.id }),
        ConflictException,
        'CACAMBA_AINDA_NA_SUBCONTRATADA',
      );
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('caçamba já coletada → 409', async () => {
      await esperarErro(vender({ cacambaId: c.cacambas.coletada.id }), ConflictException, 'CACAMBA_JA_COLETADA');
      expect(await totalMovimentacoes()).toBe(0);
    });

    it('a segunda venda da mesma caçamba → 409, sem segunda movimentação', async () => {
      await vender();
      await esperarErro(vender(), ConflictException, 'CACAMBA_JA_COLETADA');
      expect(await totalMovimentacoes()).toBe(1);
      expect((await lerCacamba(c.cacambas.cheia.id)).versaoBackend).toBe(2);
    });

    it('peso bruto que não passa da tara → 422', async () => {
      await esperarErro(vender({ pesoBrutoKg: 2410 }), UnprocessableEntityException, 'PESO_LIQUIDO_INVALIDO');
      await esperarIntacta();
    });

    it('data no futuro → 422', async () => {
      const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await esperarErro(vender({ dataHora: amanha }), UnprocessableEntityException, 'DATA_NO_FUTURO');
      await esperarIntacta();
    });
  });

  describe('caçamba bloqueada por divergência de peso', () => {
    const bloquearR010 = () =>
      service.registrarRetornoCheia(
        {
          cacambaId: c.cacambas.naSub.id,
          pesoBrutoKg: 13430,
          numeroNf: 'NF-1001',
          pesoNfKg: 10000,
          localDestinoId: c.locais.misto.id,
          justificativa: 'NF da subcontratada com peso diferente',
        },
        c.usuario.id,
      );
    const corrigirNf = (mudancas: Partial<CorrecaoNfDto> = {}) =>
      service.registrarCorrecaoNf({ cacambaId: c.cacambas.naSub.id, pesoNfKg: 10800, ...mudancas }, c.usuario.id);

    it('não pode ser vendida enquanto estiver bloqueada → 409', async () => {
      await bloquearR010();
      await esperarErro(
        vender({ cacambaId: c.cacambas.naSub.id, pesoBrutoKg: 13430 }),
        ConflictException,
        'CACAMBA_BLOQUEADA_PARA_VENDA',
      );
      expect(await totalMovimentacoes()).toBe(1);
      expect(await lerCacamba(c.cacambas.naSub.id)).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', bloqueada: true });
    });

    it('depois que a correção da NF a libera, a venda é aceita', async () => {
      await bloquearR010();
      await corrigirNf();

      const r = await vender({ cacambaId: c.cacambas.naSub.id, pesoBrutoKg: 13430 });
      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'VENDA_COLETA',
        localOrigem: { nome: 'Pátio Misto' },
        pesoLiquidoKg: '11000.00',
      });
      expect(r.cacamba).toMatchObject({ statusCarga: 'COLETADA', bloqueada: false });
    });

    it('a correção que não resolve a divergência mantém o bloqueio, e a venda continua recusada', async () => {
      await bloquearR010();
      await corrigirNf({ pesoNfKg: 10500, justificativa: 'NF reemitida' });
      await esperarErro(
        vender({ cacambaId: c.cacambas.naSub.id, pesoBrutoKg: 13430 }),
        ConflictException,
        'CACAMBA_BLOQUEADA_PARA_VENDA',
      );
    });
  });

  describe('o ciclo completo da caçamba', () => {
    it('saída, retorno e venda ficam no histórico, e a caçamba termina coletada', async () => {
      const r1 = c.cacambas.r1;
      await service.registrarSaidaVazia(
        {
          cacambaId: r1.id,
          subcontratadaId: c.subcontratadas.sub1.id,
          materialId: c.materiais.material1.id,
        },
        c.usuario.id,
      );
      await service.registrarRetornoCheia(
        {
          cacambaId: r1.id,
          pesoBrutoKg: 12400,
          numeroNf: 'NF-1',
          pesoNfKg: 10000,
          localDestinoId: c.locais.cheias.id,
        },
        c.usuario.id,
      );
      const venda = await vender({ cacambaId: r1.id, pesoBrutoKg: 12390 });

      expect(venda.movimentacao).toMatchObject({ pesoLiquidoKg: '9990.00', localOrigem: { nome: 'Pátio Cheias' } });
      const historico = await service.listar({ cacambaId: r1.id });
      expect(historico.map((m) => m.tipoOperacao)).toEqual(['VENDA_COLETA', 'RETORNO_CHEIA', 'SAIDA_VAZIA']);
      expect(await lerCacamba(r1.id)).toMatchObject({
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
        materialAtualId: null,
        bloqueada: false,
        versaoBackend: 4,
      });
    });

    it('venda anterior ao retorno → 422, sem alterar a caçamba', async () => {
      const r1 = c.cacambas.r1;
      await service.registrarSaidaVazia(
        {
          cacambaId: r1.id,
          subcontratadaId: c.subcontratadas.sub1.id,
          materialId: c.materiais.material1.id,
        },
        c.usuario.id,
      );
      await service.registrarRetornoCheia(
        {
          cacambaId: r1.id,
          pesoBrutoKg: 12400,
          numeroNf: 'NF-1',
          pesoNfKg: 10000,
          localDestinoId: c.locais.cheias.id,
        },
        c.usuario.id,
      );

      await esperarErro(
        vender({ cacambaId: r1.id, pesoBrutoKg: 12400, dataHora: '2020-01-01T10:00:00Z' }),
        UnprocessableEntityException,
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
      );
      expect(await totalMovimentacoes()).toBe(2);
      expect(await lerCacamba(r1.id)).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', versaoBackend: 3 });
    });
  });

  describe('atomicidade', () => {
    it('se a atualização da caçamba falha, a movimentação também não é gravada', async () => {
      await banco.pool.query(`
        CREATE OR REPLACE FUNCTION teste_falha_update_cacamba() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'falha simulada no update'; END;
        $$ LANGUAGE plpgsql`);
      await banco.pool.query(`
        CREATE TRIGGER teste_falha BEFORE UPDATE ON cacambas
        FOR EACH ROW EXECUTE FUNCTION teste_falha_update_cacamba()`);
      try {
        const erro = await vender().then(
          () => null,
          (e: unknown) => e,
        );
        // o Drizzle embrulha o erro do Postgres; a causa original fica em `cause`
        expect(String((erro as Error | null)?.cause)).toContain('falha simulada');
      } finally {
        await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
        await banco.pool.query('DROP FUNCTION IF EXISTS teste_falha_update_cacamba()');
      }

      await esperarIntacta();
    });

    it('um usuário inexistente é recusado pelo banco e não deixa rastro', async () => {
      await expect(
        service.registrarVendaColeta(
          {
            cacambaId: c.cacambas.cheia.id,
            materialId: c.materiais.material1.id,
            pesoBrutoKg: 12410,
          },
          99999,
        ),
      ).rejects.toThrow();
      await esperarIntacta();
    });
  });

  describe('lançamentos ao mesmo tempo', () => {
    it('só um vence quando vários tentam vender a mesma caçamba', async () => {
      const resultados = await Promise.allSettled(Array.from({ length: 6 }, () => vender()));

      const vencedores = resultados.filter((r) => r.status === 'fulfilled');
      const recusados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(vencedores).toHaveLength(1);
      expect(recusados).toHaveLength(5);
      for (const r of recusados) {
        expect(r.reason).toBeInstanceOf(ConflictException);
        expect((r.reason as ConflictException).getResponse()).toMatchObject({ codigo: 'CACAMBA_JA_COLETADA' });
      }
      expect(await totalMovimentacoes()).toBe(1);
      expect((await lerCacamba(c.cacambas.cheia.id)).versaoBackend).toBe(2);
    });

    it('caçambas diferentes não se bloqueiam', async () => {
      const x = await novaCacamba();
      const resultados = await Promise.allSettled([
        vender(),
        vender({ cacambaId: x.id, materialId: c.materiais.materialRollOn.id, pesoBrutoKg: 12400 }),
      ]);
      expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(await totalMovimentacoes()).toBe(2);
    });
  });
});
