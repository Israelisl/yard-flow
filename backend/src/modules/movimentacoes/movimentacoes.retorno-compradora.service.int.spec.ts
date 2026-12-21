import { ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { asc, count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas, locais, movimentacoes } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { criarMovimentacoesService } from '../../test-utils/servicos';
import { RetornoCompradoraDto } from './dto/retorno-compradora.dto';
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

describe('MovimentacoesService — retorno da compradora e troca de fixas (banco de testes)', () => {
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

  const retornar = (mudancas: Partial<RetornoCompradoraDto> = {}, servico = service) =>
    servico.registrarRetornoCompradora({ cacambaId: c.cacambas.coletada.id, ...mudancas }, c.usuario.id);

  const lerCacamba = async (id: number) => (await banco.db.select().from(cacambas).where(eq(cacambas.id, id)))[0];
  const lerMovimentacoes = async () => banco.db.select().from(movimentacoes).orderBy(asc(movimentacoes.tipoOperacao));
  const totalMovimentacoes = async () => (await banco.db.select({ n: count() }).from(movimentacoes))[0].n;
  /** Uma caçamba a mais, por padrão uma fixa de giro (roll-on reta, como a R030) em enchimento na baia. */
  const novaCacamba = async (mudancas: Partial<typeof cacambas.$inferInsert> = {}) => {
    const [nova] = await banco.db
      .insert(cacambas)
      .values({
        tenantId: c.empresa.id,
        numero: 'F001',
        tipoRecipiente: 'ROLL_ON_RETA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        proprietarioId: c.transportadoras.A.id,
        taraPadraoKg: '2370.00',
        statusCarga: 'EM_ENCHIMENTO',
        localId: c.locais.fixas.id,
        materialAtualId: c.materiais.material1.id,
        ...mudancas,
      })
      .returning();
    return nova;
  };
  /** Uma somente-fixa coletada, que volta da compradora (roll-on reta, como a RF01 da baia). */
  const somenteFixaColetada = () =>
    novaCacamba({
      numero: 'RF02',
      perfilUso: 'SOMENTE_FIXA',
      statusCarga: 'COLETADA',
      localId: c.locais.fora.id,
      materialAtualId: null,
    });
  const esperarColetadaIntacta = async () => {
    expect(await totalMovimentacoes()).toBe(0);
    expect(await lerCacamba(c.cacambas.coletada.id)).toMatchObject({
      statusCarga: 'COLETADA',
      localId: c.locais.fora.id,
      materialAtualId: null,
      versaoBackend: 1,
    });
  };

  describe('volta para as vazias de giro', () => {
    it('grava o retorno, sem material e com a tara cadastrada, e deixa a caçamba vazia no local de vazias', async () => {
      const r = await retornar({ motorista: 'José da Silva', observacao: 'Chegou lavada' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'RETORNO_COMPRADORA',
        cacamba: { id: c.cacambas.coletada.id, numero: 'R030' },
        localOrigem: { nome: 'Fora de Operação' },
        localDestino: { nome: 'Pátio Vazias' },
        subcontratada: null,
        material: null,
        usuario: { id: c.usuario.id },
        motorista: 'José da Silva',
        taraKg: '2380.00',
        pesoBrutoKg: null, // não há pesagem na volta
        pesoLiquidoKg: null,
        numeroNf: null,
        pesoNfKg: null,
        divergenciaPercentual: null,
        justificativa: null,
        grupoTrocaId: null,
        observacao: 'Chegou lavada',
      });
      expect(r.cacamba).toMatchObject({
        statusCarga: 'VAZIA',
        perfilUso: 'GIRO_SUBCONTRATADA',
        bloqueada: false,
        local: { nome: 'Pátio Vazias' },
        subcontratada: null,
        materialAtual: null,
      });
      expect(r.avisos).toEqual([]);
      expect(r.substituida).toBeNull();

      expect(await totalMovimentacoes()).toBe(1);
      expect(await lerCacamba(c.cacambas.coletada.id)).toMatchObject({
        statusCarga: 'VAZIA',
        localId: c.locais.vazias.id,
        subcontratadaId: null,
        materialAtualId: null,
        perfilUso: 'GIRO_SUBCONTRATADA',
        taraPadraoKg: '2380.00',
        versaoBackend: 2,
      });
    });

    it('sem data, vale o momento do lançamento; a caçamba é atualizada nesse instante', async () => {
      const agora = new Date('2026-11-05T13:00:00.000Z');
      const r = await service.registrarRetornoCompradora({ cacambaId: c.cacambas.coletada.id }, c.usuario.id, agora);
      expect(r.movimentacao.dataHora).toEqual(agora);
      expect((await lerCacamba(c.cacambas.coletada.id)).dataAtualizacao).toEqual(agora);
    });

    it('com data informada, vale essa data, e não a do lançamento', async () => {
      const r = await retornar({ dataHora: '2026-11-05T08:30:00-03:00' });
      expect(r.movimentacao.dataHora).toEqual(new Date('2026-11-05T11:30:00.000Z'));
      expect(r.movimentacao.criadoEm.getTime()).not.toBe(r.movimentacao.dataHora.getTime());
    });

    it('null nos campos opcionais vale como "não informado"', async () => {
      const r = await retornar({
        cacambaSubstituidaId: null,
        localDestinoId: null,
        motorista: null,
        observacao: null,
        dataHora: null,
      } as unknown as Partial<RetornoCompradoraDto>);
      expect(r.movimentacao).toMatchObject({
        localDestino: { nome: 'Pátio Vazias' },
        motorista: null,
        observacao: null,
      });
      expect(r.substituida).toBeNull();
    });

    it('a de giro sem substituída vai para as vazias, mesmo havendo uma única fixa que ela poderia substituir', async () => {
      const f = await novaCacamba();
      const r = await retornar();
      expect(r.cacamba).toMatchObject({ statusCarga: 'VAZIA', local: { nome: 'Pátio Vazias' } });
      expect(r.substituida).toBeNull();
      expect((await lerCacamba(f.id)).statusCarga).toBe('EM_ENCHIMENTO');
    });

    it('a caçamba volta pronta para uma nova saída para a subcontratada', async () => {
      await retornar();
      const saida = await service.registrarSaidaVazia(
        {
          cacambaId: c.cacambas.coletada.id,
          subcontratadaId: c.subcontratadas.sub1.id,
          materialId: c.materiais.material1.id,
        },
        c.usuario.id,
      );
      expect(saida.cacamba).toMatchObject({ statusCarga: 'EM_ENCHIMENTO', subcontratada: { nome: 'Subcontratada 1' } });
    });

    describe('o local de destino', () => {
      it('com um local de vazias informado, a caçamba vai para ele', async () => {
        const [outro] = await banco.db
          .insert(locais)
          .values({ tenantId: c.empresa.id, nome: 'Outro de Vazias', funcao: 'VAZIAS_GIRO' })
          .returning();
        const r = await retornar({ localDestinoId: outro.id });
        expect(r.cacamba.local).toEqual({ id: outro.id, nome: 'Outro de Vazias' });
      });

      it('sem local, ignora o de vazias inativo e usa o único ativo', async () => {
        await banco.db
          .insert(locais)
          .values({ tenantId: c.empresa.id, nome: 'Vazias Antigo', funcao: 'VAZIAS_GIRO', ativo: false });
        expect((await retornar()).cacamba.local?.id).toBe(c.locais.vazias.id);
      });

      it('sem local e com mais de um de vazias ativo → 422, e informando um deles funciona', async () => {
        const [outro] = await banco.db
          .insert(locais)
          .values({ tenantId: c.empresa.id, nome: 'Outro de Vazias', funcao: 'VAZIAS_GIRO' })
          .returning();
        await esperarErro(retornar(), UnprocessableEntityException, 'LOCAL_DESTINO_OBRIGATORIO');
        await esperarColetadaIntacta();
        expect((await retornar({ localDestinoId: outro.id })).cacamba.local?.id).toBe(outro.id);
      });

      it('sem local e sem nenhum de vazias ativo → 422', async () => {
        await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.vazias.id));
        await esperarErro(retornar(), UnprocessableEntityException, 'LOCAL_DESTINO_OBRIGATORIO');
        await esperarColetadaIntacta();
      });

      it('local inexistente → 422', async () => {
        await esperarErro(retornar({ localDestinoId: 99999 }), UnprocessableEntityException, 'LOCAL_NAO_ENCONTRADO');
        await esperarColetadaIntacta();
      });

      it('local inativo → 422', async () => {
        await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.vazias.id));
        await esperarErro(
          retornar({ localDestinoId: c.locais.vazias.id }),
          UnprocessableEntityException,
          'LOCAL_INATIVO',
        );
        await esperarColetadaIntacta();
      });

      it.each(['fixas', 'misto', 'cheias', 'fora'] as const)('local de %s → 422', async (nome) => {
        await esperarErro(
          retornar({ localDestinoId: c.locais[nome].id }),
          UnprocessableEntityException,
          'LOCAL_NAO_RECEBE_VAZIA',
        );
        await esperarColetadaIntacta();
      });
    });

    describe('quando o retorno é recusado', () => {
      it('caçamba inexistente → 404', async () => {
        await esperarErro(retornar({ cacambaId: 99999 }), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
        expect(await totalMovimentacoes()).toBe(0);
      });

      it.each(['r1', 'fixa', 'naSub', 'cheia'] as const)('caçamba que não está coletada (%s) → 409', async (nome) => {
        await esperarErro(retornar({ cacambaId: c.cacambas[nome].id }), ConflictException, 'CACAMBA_NAO_ESTA_COLETADA');
        expect(await totalMovimentacoes()).toBe(0);
      });

      it('o segundo retorno da mesma caçamba → 409, sem segunda movimentação', async () => {
        await retornar();
        await esperarErro(retornar(), ConflictException, 'CACAMBA_NAO_ESTA_COLETADA');
        expect(await totalMovimentacoes()).toBe(1);
      });

      it('data no futuro → 422', async () => {
        const futuro = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        await esperarErro(retornar({ dataHora: futuro }), UnprocessableEntityException, 'DATA_NO_FUTURO');
        await esperarColetadaIntacta();
      });

      it('retorno anterior à venda → 422, sem alterar a caçamba', async () => {
        await service.registrarVendaColeta(
          {
            cacambaId: c.cacambas.cheia.id,
            materialId: c.materiais.material1.id,
            pesoBrutoKg: 12410,
            dataHora: '2026-11-04T10:00:00-03:00',
          },
          c.usuario.id,
        );
        await esperarErro(
          retornar({ cacambaId: c.cacambas.cheia.id, dataHora: '2026-11-04T09:59:59-03:00' }),
          UnprocessableEntityException,
          'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
        );
        expect(await totalMovimentacoes()).toBe(1);
        expect((await lerCacamba(c.cacambas.cheia.id)).versaoBackend).toBe(2);
        const r = await retornar({ cacambaId: c.cacambas.cheia.id, dataHora: '2026-11-04T10:00:00-03:00' });
        expect(r.cacamba.statusCarga).toBe('VAZIA');
      });
    });
  });

  describe('troca de fixas', () => {
    it('a que chega assume o local e o material da fixa, que fica cheia para venda na baia', async () => {
      const f = await novaCacamba();
      const r = await retornar({ cacambaSubstituidaId: f.id, motorista: 'José', observacao: 'Troca do turno' });

      expect(r.movimentacao).toMatchObject({
        tipoOperacao: 'RETORNO_COMPRADORA',
        cacamba: { numero: 'R030' },
        localOrigem: { nome: 'Fora de Operação' },
        localDestino: { nome: 'Pátio Fixas' },
        material: { nome: 'Material 1' },
        motorista: 'José',
        taraKg: '2380.00',
        pesoBrutoKg: null,
        pesoLiquidoKg: null,
        observacao: 'Troca do turno',
      });
      expect(r.movimentacao.grupoTrocaId).toMatch(/^[0-9a-f-]{36}$/);
      expect(r.cacamba).toMatchObject({
        statusCarga: 'EM_ENCHIMENTO',
        perfilUso: 'GIRO_SUBCONTRATADA', // fixa é situação, não perfil
        local: { nome: 'Pátio Fixas' },
        materialAtual: { nome: 'Material 1' },
      });
      expect(r.substituida?.movimentacao).toMatchObject({
        tipoOperacao: 'TROCA_FIXA',
        cacamba: { id: f.id, numero: 'F001' },
        localOrigem: { nome: 'Pátio Fixas' },
        localDestino: { nome: 'Pátio Fixas' },
        material: { nome: 'Material 1' },
        motorista: null,
        taraKg: '2370.00',
        pesoBrutoKg: null,
        observacao: null,
        grupoTrocaId: r.movimentacao.grupoTrocaId,
      });
      expect(r.substituida?.movimentacao.dataHora).toEqual(r.movimentacao.dataHora);
      expect(r.substituida?.cacamba).toMatchObject({
        id: f.id,
        statusCarga: 'CHEIA_P_VENDA',
        bloqueada: false,
        local: { nome: 'Pátio Fixas' }, // continua na baia até ser coletada
        materialAtual: { nome: 'Material 1' },
      });
      expect(r.avisos).toEqual([
        {
          codigo: 'FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA',
          mensagem:
            'A caçamba R030 entrou no lugar da F001 em Pátio Fixas, com Material 1; a F001 ficou cheia para venda.',
        },
      ]);

      expect(await totalMovimentacoes()).toBe(2);
      expect(await lerCacamba(c.cacambas.coletada.id)).toMatchObject({
        statusCarga: 'EM_ENCHIMENTO',
        localId: c.locais.fixas.id,
        materialAtualId: c.materiais.material1.id,
        versaoBackend: 2,
      });
      expect(await lerCacamba(f.id)).toMatchObject({
        statusCarga: 'CHEIA_P_VENDA',
        localId: c.locais.fixas.id,
        materialAtualId: c.materiais.material1.id,
        versaoBackend: 2,
      });
    });

    it('cada troca tem o seu grupo', async () => {
      const f1 = await novaCacamba();
      const f2 = await novaCacamba({ numero: 'F002' });
      const x = await novaCacamba({
        numero: 'R031',
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
        materialAtualId: null,
      });
      const a = await retornar({ cacambaSubstituidaId: f1.id });
      const b = await retornar({ cacambaId: x.id, cacambaSubstituidaId: f2.id });
      expect(a.movimentacao.grupoTrocaId).not.toBe(b.movimentacao.grupoTrocaId);
    });

    it('a fixa substituída é vendida depois pela venda/coleta normal, e a nova fixa segue em enchimento', async () => {
      const f = await novaCacamba();
      await retornar({ cacambaSubstituidaId: f.id, dataHora: '2026-11-05T08:00:00-03:00' });
      const venda = await service.registrarVendaColeta(
        {
          cacambaId: f.id,
          materialId: c.materiais.material1.id,
          pesoBrutoKg: 12370,
          dataHora: '2026-11-05T09:00:00-03:00',
        },
        c.usuario.id,
      );

      expect(venda.movimentacao).toMatchObject({ localOrigem: { nome: 'Pátio Fixas' }, grupoTrocaId: null });
      expect(venda.cacamba).toMatchObject({ statusCarga: 'COLETADA', materialAtual: null });
      expect((await lerCacamba(c.cacambas.coletada.id)).statusCarga).toBe('EM_ENCHIMENTO');
      expect((await service.listar({ cacambaId: f.id })).map((m) => m.tipoOperacao)).toEqual([
        'VENDA_COLETA',
        'TROCA_FIXA',
      ]);
      expect(await service.listar({ tipoOperacao: 'TROCA_FIXA' })).toHaveLength(1);
    });

    it('vale também para a fixa em local misto', async () => {
      const f = await novaCacamba({ localId: c.locais.misto.id });
      const r = await retornar({ cacambaSubstituidaId: f.id });
      expect(r.cacamba.local?.nome).toBe('Pátio Misto');
      expect(r.substituida?.cacamba).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', local: { nome: 'Pátio Misto' } });
    });

    it('a fixa de outra transportadora só é trocada por caçamba que aceita o material dela', async () => {
      const f = await novaCacamba({
        proprietarioId: c.transportadoras.B.id,
        materialAtualId: c.materiais.material3.id,
      });
      await esperarErro(
        retornar({ cacambaSubstituidaId: f.id }),
        UnprocessableEntityException,
        'MATERIAL_DE_OUTRO_PROPRIETARIO',
      );
      await esperarColetadaIntacta();
    });

    describe('quando a troca é recusada, nada muda nas duas caçambas', () => {
      const esperarFixaIntacta = async (id: number) => {
        const fixa = await lerCacamba(id);
        expect(fixa.versaoBackend).toBe(1);
      };

      it('caçamba substituída inexistente → 422', async () => {
        await esperarErro(
          retornar({ cacambaSubstituidaId: 99999 }),
          UnprocessableEntityException,
          'CACAMBA_SUBSTITUIDA_NAO_ENCONTRADA',
        );
        await esperarColetadaIntacta();
      });

      it('a caçamba que chega inexistente → 404, antes da substituída', async () => {
        await esperarErro(
          retornar({ cacambaId: 99999, cacambaSubstituidaId: 99998 }),
          NotFoundException,
          'CACAMBA_NAO_ENCONTRADA',
        );
      });

      it('a que chega não está coletada → 409, mesmo com uma fixa válida', async () => {
        const f = await novaCacamba();
        await esperarErro(
          retornar({ cacambaId: c.cacambas.r1.id, cacambaSubstituidaId: f.id }),
          ConflictException,
          'CACAMBA_NAO_ESTA_COLETADA',
        );
        await esperarFixaIntacta(f.id);
      });

      it.each([
        ['vazia no pátio', 'r1'],
        ['na subcontratada', 'naSub'],
        ['cheia para venda', 'cheia'],
      ] as const)('substituída %s → 409', async (_n, nome) => {
        await esperarErro(
          retornar({ cacambaSubstituidaId: c.cacambas[nome].id }),
          ConflictException,
          'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
        );
        await esperarColetadaIntacta();
        await esperarFixaIntacta(c.cacambas[nome].id);
      });

      it('a própria caçamba como substituída → 409', async () => {
        await esperarErro(
          retornar({ cacambaSubstituidaId: c.cacambas.coletada.id }),
          ConflictException,
          'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
        );
        await esperarColetadaIntacta();
      });

      it('fixa sem material registrado → 409', async () => {
        const f = await novaCacamba({ materialAtualId: null });
        await esperarErro(
          retornar({ cacambaSubstituidaId: f.id }),
          ConflictException,
          'CACAMBA_SUBSTITUIDA_SEM_MATERIAL',
        );
        await esperarColetadaIntacta();
        await esperarFixaIntacta(f.id);
      });

      it('de giro no lugar de uma somente-fixa → 422', async () => {
        await esperarErro(
          retornar({ cacambaSubstituidaId: c.cacambas.fixa.id }),
          UnprocessableEntityException,
          'PERFIL_DIFERENTE_DA_SUBSTITUIDA',
        );
        await esperarColetadaIntacta();
        await esperarFixaIntacta(c.cacambas.fixa.id);
      });

      it('tipo diferente → 422', async () => {
        const f = await novaCacamba({ tipoRecipiente: 'ROLL_ON_ECOLOGICA' });
        await esperarErro(
          retornar({ cacambaSubstituidaId: f.id }),
          UnprocessableEntityException,
          'TIPO_DIFERENTE_DA_SUBSTITUIDA',
        );
        await esperarColetadaIntacta();
      });

      it('compradora do material da fixa inativa → 422', async () => {
        const f = await novaCacamba({ materialAtualId: c.materiais.materialDeCompradoraInativa.id });
        await esperarErro(retornar({ cacambaSubstituidaId: f.id }), UnprocessableEntityException, 'COMPRADORA_INATIVA');
      });

      it('substituída na subcontratada → 409, e a mensagem diz onde ela está', async () => {
        const erro = await retornar({ cacambaSubstituidaId: c.cacambas.naSub.id }).catch((e: ConflictException) => e);
        expect((erro as ConflictException).getResponse()).toMatchObject({
          codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
          message: 'A caçamba R010 está na subcontratada Subcontratada 1, e não numa baia do pátio.',
        });
      });

      it('material da fixa inativo → 422', async () => {
        const f = await novaCacamba({ materialAtualId: c.materiais.materialInativo.id });
        await esperarErro(retornar({ cacambaSubstituidaId: f.id }), UnprocessableEntityException, 'MATERIAL_INATIVO');
      });

      it('material só de roll-on não passa para uma poli → 422', async () => {
        const poli = await novaCacamba({
          numero: 'P050',
          tipoRecipiente: 'POLI_ECOLOGICA',
          statusCarga: 'COLETADA',
          localId: c.locais.fora.id,
          materialAtualId: null,
        });
        const f = await novaCacamba({
          tipoRecipiente: 'POLI_ECOLOGICA',
          materialAtualId: c.materiais.materialRollOn.id,
        });
        await esperarErro(
          retornar({ cacambaId: poli.id, cacambaSubstituidaId: f.id }),
          UnprocessableEntityException,
          'MATERIAL_SO_ROLL_ON',
        );
      });

      it('baia inativa → 422', async () => {
        const f = await novaCacamba();
        await banco.db.update(locais).set({ ativo: false }).where(eq(locais.id, c.locais.fixas.id));
        await esperarErro(retornar({ cacambaSubstituidaId: f.id }), UnprocessableEntityException, 'LOCAL_INATIVO');
        await esperarFixaIntacta(f.id);
      });

      it('troca anterior à última movimentação da fixa → 422', async () => {
        const f = await novaCacamba();
        await banco.db.insert(movimentacoes).values({
          tenantId: c.empresa.id,
          tipoOperacao: 'MOVIMENTACAO_INTERNA',
          dataHora: new Date('2026-11-05T12:00:00.000Z'),
          cacambaId: f.id,
          localOrigemId: c.locais.misto.id,
          localDestinoId: c.locais.fixas.id,
          usuarioId: c.usuario.id,
          taraKg: '2370.00',
        });
        await esperarErro(
          retornar({ cacambaSubstituidaId: f.id, dataHora: '2026-11-05T11:59:59Z' }),
          UnprocessableEntityException,
          'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
        );
        expect(await totalMovimentacoes()).toBe(1);
        expect(
          (await retornar({ cacambaSubstituidaId: f.id, dataHora: '2026-11-05T12:00:00Z' })).substituida,
        ).not.toBeNull();
      });
    });
  });

  describe('caçamba somente-fixa que volta da compradora', () => {
    it('com uma única fixa somente-fixa compatível, o sistema escolhe a substituída e avisa', async () => {
      const rf02 = await somenteFixaColetada();
      const r = await retornar({ cacambaId: rf02.id });

      expect(r.cacamba).toMatchObject({
        statusCarga: 'EM_ENCHIMENTO',
        perfilUso: 'SOMENTE_FIXA',
        local: { nome: 'Pátio Fixas' },
      });
      expect(r.substituida?.cacamba).toMatchObject({
        id: c.cacambas.fixa.id,
        numero: 'RF01',
        statusCarga: 'CHEIA_P_VENDA',
      });
      expect(r.avisos.map((a) => a.codigo)).toEqual([
        'SUBSTITUIDA_ESCOLHIDA_PELO_SISTEMA',
        'FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA',
      ]);
    });

    it('as fixas de giro e as de outro tipo não contam na escolha do sistema', async () => {
      await novaCacamba(); // de giro, mesmo tipo
      await novaCacamba({ numero: 'RF09', perfilUso: 'SOMENTE_FIXA', tipoRecipiente: 'ROLL_ON_ECOLOGICA' });
      const rf02 = await somenteFixaColetada();
      expect((await retornar({ cacambaId: rf02.id })).substituida?.cacamba.id).toBe(c.cacambas.fixa.id);
    });

    it('com mais de uma fixa possível → 422, e informando qual funciona', async () => {
      const outra = await novaCacamba({ numero: 'RF03', perfilUso: 'SOMENTE_FIXA' });
      const rf02 = await somenteFixaColetada();
      await esperarErro(
        retornar({ cacambaId: rf02.id }),
        UnprocessableEntityException,
        'CACAMBA_SUBSTITUIDA_OBRIGATORIA',
      );
      expect(await totalMovimentacoes()).toBe(0);

      const r = await retornar({ cacambaId: rf02.id, cacambaSubstituidaId: outra.id });
      expect(r.substituida?.cacamba.id).toBe(outra.id);
      expect(r.avisos.map((a) => a.codigo)).toEqual(['FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA']);
    });

    it('sem nenhuma fixa possível → 422', async () => {
      await banco.db.update(cacambas).set({ statusCarga: 'CHEIA_P_VENDA' }).where(eq(cacambas.id, c.cacambas.fixa.id));
      const rf02 = await somenteFixaColetada();
      await esperarErro(
        retornar({ cacambaId: rf02.id }),
        UnprocessableEntityException,
        'CACAMBA_SUBSTITUIDA_OBRIGATORIA',
      );
    });

    it('com local de destino informado, o sistema não escolhe: ela não vai para as vazias (422)', async () => {
      const rf02 = await somenteFixaColetada();
      await esperarErro(
        retornar({ cacambaId: rf02.id, localDestinoId: c.locais.vazias.id }),
        UnprocessableEntityException,
        'CACAMBA_SUBSTITUIDA_OBRIGATORIA',
      );
      expect((await lerCacamba(c.cacambas.fixa.id)).statusCarga).toBe('EM_ENCHIMENTO');
    });

    it('a somente-fixa não entra no lugar de uma de giro (422)', async () => {
      const f = await novaCacamba();
      const rf02 = await somenteFixaColetada();
      await esperarErro(
        retornar({ cacambaId: rf02.id, cacambaSubstituidaId: f.id }),
        UnprocessableEntityException,
        'PERFIL_DIFERENTE_DA_SUBSTITUIDA',
      );
    });
  });

  describe('fixas que a caçamba pode substituir (lista da tela)', () => {
    it('lista só as fixas em enchimento na baia compatíveis com a que chega', async () => {
      const f1 = await novaCacamba({ numero: 'F010' });
      const f2 = await novaCacamba({ numero: 'F002', localId: c.locais.misto.id });
      await novaCacamba({ numero: 'F003', tipoRecipiente: 'POLI_ECOLOGICA' }); // outro tipo
      await novaCacamba({
        numero: 'F004',
        proprietarioId: c.transportadoras.B.id,
        materialAtualId: c.materiais.material3.id,
      });
      await novaCacamba({ numero: 'F005', statusCarga: 'CHEIA_P_VENDA', localId: c.locais.cheias.id }); // não está na baia
      await novaCacamba({ numero: 'F006', materialAtualId: null }); // sem material

      const lista = await service.listarFixasSubstituiveis(c.cacambas.coletada.id);
      // na ordem natural dos números, e no mesmo formato da listagem de caçambas
      expect(lista.map((x) => x.numero)).toEqual(['F002', 'F010']);
      expect(lista[0]).toMatchObject({
        id: f2.id,
        local: { nome: 'Pátio Misto' },
        materialAtual: { nome: 'Material 1' },
      });
      expect(lista[1].id).toBe(f1.id);
    });

    it('para a somente-fixa, lista só as somente-fixas', async () => {
      await novaCacamba();
      const rf02 = await somenteFixaColetada();
      expect((await service.listarFixasSubstituiveis(rf02.id)).map((x) => x.numero)).toEqual(['RF01']);
    });

    it('lista vazia quando não há fixa possível', async () => {
      expect(await service.listarFixasSubstituiveis(c.cacambas.coletada.id)).toEqual([]);
    });

    it('caçamba inexistente → 404; caçamba que não está coletada → 409', async () => {
      await esperarErro(service.listarFixasSubstituiveis(99999), NotFoundException, 'CACAMBA_NAO_ENCONTRADA');
      await esperarErro(
        service.listarFixasSubstituiveis(c.cacambas.r1.id),
        ConflictException,
        'CACAMBA_NAO_ESTA_COLETADA',
      );
    });

    it('toda fixa da lista é aceita na troca', async () => {
      await novaCacamba({ numero: 'F010' });
      await novaCacamba({ numero: 'F002', localId: c.locais.misto.id });
      const [primeira] = await service.listarFixasSubstituiveis(c.cacambas.coletada.id);
      expect((await retornar({ cacambaSubstituidaId: primeira.id })).substituida?.cacamba.id).toBe(primeira.id);
    });
  });

  describe('atomicidade', () => {
    it('se a atualização da fixa substituída falha, nada é gravado nas duas caçambas', async () => {
      const f = await novaCacamba();
      await banco.pool.query(`
        CREATE OR REPLACE FUNCTION teste_falha_update_cacamba() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'falha simulada no update'; END;
        $$ LANGUAGE plpgsql`);
      await banco.pool.query(`
        CREATE TRIGGER teste_falha BEFORE UPDATE ON cacambas
        FOR EACH ROW WHEN (NEW.status_carga = 'CHEIA_P_VENDA') EXECUTE FUNCTION teste_falha_update_cacamba()`);
      try {
        const erro = await retornar({ cacambaSubstituidaId: f.id }).then(
          () => null,
          (e: unknown) => e,
        );
        expect(String((erro as Error | null)?.cause)).toContain('falha simulada');
      } finally {
        await banco.pool.query('DROP TRIGGER IF EXISTS teste_falha ON cacambas');
        await banco.pool.query('DROP FUNCTION IF EXISTS teste_falha_update_cacamba()');
      }

      await esperarColetadaIntacta();
      expect(await lerCacamba(f.id)).toMatchObject({ statusCarga: 'EM_ENCHIMENTO', versaoBackend: 1 });
    });

    it('um usuário inexistente é recusado pelo banco e não deixa rastro', async () => {
      const f = await novaCacamba();
      await expect(
        service.registrarRetornoCompradora({ cacambaId: c.cacambas.coletada.id, cacambaSubstituidaId: f.id }, 99999),
      ).rejects.toThrow();
      await esperarColetadaIntacta();
      expect((await lerCacamba(f.id)).versaoBackend).toBe(1);
    });
  });

  describe('lançamentos ao mesmo tempo', () => {
    it('só um vence quando vários tentam o retorno da mesma caçamba', async () => {
      const resultados = await Promise.allSettled(Array.from({ length: 6 }, () => retornar()));
      const recusados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of recusados) {
        expect(r.reason).toBeInstanceOf(ConflictException);
        expect((r.reason as ConflictException).getResponse()).toMatchObject({ codigo: 'CACAMBA_NAO_ESTA_COLETADA' });
      }
      expect(await totalMovimentacoes()).toBe(1);
    });

    it('duas caçambas não entram no lugar da mesma fixa', async () => {
      const f = await novaCacamba();
      const outras = await Promise.all(
        [1, 2, 3, 4, 5].map((n) =>
          novaCacamba({
            numero: `R03${n}`,
            statusCarga: 'COLETADA',
            localId: c.locais.fora.id,
            materialAtualId: null,
          }),
        ),
      );
      const resultados = await Promise.allSettled(
        [c.cacambas.coletada, ...outras].map((x) => retornar({ cacambaId: x.id, cacambaSubstituidaId: f.id })),
      );
      const recusados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of recusados) {
        expect((r.reason as ConflictException).getResponse()).toMatchObject({
          codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
        });
      }
      expect(await totalMovimentacoes()).toBe(2);
      expect(await lerCacamba(f.id)).toMatchObject({ statusCarga: 'CHEIA_P_VENDA', versaoBackend: 2 });
    });

    it('pedidos cruzados sobre as mesmas duas caçambas não travam o banco: cada um tem uma resposta de negócio', async () => {
      const f = await novaCacamba();
      const pedidos = Array.from({ length: 10 }, (_v, i) =>
        i % 2 === 0
          ? retornar({ cacambaSubstituidaId: f.id })
          : retornar({ cacambaId: f.id, cacambaSubstituidaId: c.cacambas.coletada.id }),
      );
      const resultados = await Promise.allSettled(pedidos);
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of resultados) {
        if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(HttpException); // nenhum erro de deadlock
      }
    });

    it('caçambas diferentes em trocas diferentes não se bloqueiam', async () => {
      const f1 = await novaCacamba();
      const f2 = await novaCacamba({ numero: 'F002' });
      const x = await novaCacamba({
        numero: 'R031',
        statusCarga: 'COLETADA',
        localId: c.locais.fora.id,
        materialAtualId: null,
      });
      const resultados = await Promise.allSettled([
        retornar({ cacambaSubstituidaId: f1.id }),
        retornar({ cacambaId: x.id, cacambaSubstituidaId: f2.id }),
      ]);
      expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(await totalMovimentacoes()).toBe(4);
    });

    it('a venda da fixa e a troca ao mesmo tempo: a troca só passa se vier antes da venda', async () => {
      const f = await novaCacamba();
      const resultados = await Promise.allSettled([
        service.registrarVendaColeta(
          { cacambaId: f.id, materialId: c.materiais.material1.id, pesoBrutoKg: 12370 },
          c.usuario.id,
        ),
        retornar({ cacambaSubstituidaId: f.id }),
      ]);
      const [venda, troca] = resultados;
      expect(venda.status).toBe('fulfilled');
      const fixa = await lerCacamba(f.id);
      expect(fixa.statusCarga).toBe('COLETADA');
      if (troca.status === 'rejected') {
        expect((troca.reason as ConflictException).getResponse()).toMatchObject({
          codigo: 'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
        });
        expect(await totalMovimentacoes()).toBe(1); // só a venda
        expect((await lerCacamba(c.cacambas.coletada.id)).statusCarga).toBe('COLETADA');
      } else {
        expect(fixa.versaoBackend).toBe(3); // troca e depois venda
      }
    });
  });

  it('as movimentações da troca guardam o material da fixa e a tara de cada caçamba', async () => {
    const f = await novaCacamba();
    await retornar({ cacambaSubstituidaId: f.id });
    const [retorno, troca] = await lerMovimentacoes();
    expect(retorno).toMatchObject({
      tipoOperacao: 'RETORNO_COMPRADORA',
      materialId: c.materiais.material1.id,
      taraKg: '2380.00',
    });
    expect(troca).toMatchObject({
      tipoOperacao: 'TROCA_FIXA',
      cacambaId: f.id,
      materialId: c.materiais.material1.id,
      taraKg: '2370.00',
      grupoTrocaId: retorno.grupoTrocaId,
      usuarioId: c.usuario.id,
    });
  });
});
