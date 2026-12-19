import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, desc, eq, inArray, isNotNull, max, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DRIZZLE, Database } from '../../db/db.module';
import { cacambas, compradoras, locais, materiais, movimentacoes, subcontratadas, usuarios } from '../../db/schema';
import { CacambasService } from '../cacambas/cacambas.service';
import { CorrecaoNfDto } from './dto/correcao-nf.dto';
import { LIMITE_PADRAO, ListarMovimentacoesQuery } from './dto/listar-movimentacoes.query';
import { RetornoCheiaDto } from './dto/retorno-cheia.dto';
import { RetornoCompradoraDto } from './dto/retorno-compradora.dto';
import { SaidaVaziaDto } from './dto/saida-vazia.dto';
import { VendaColetaDto } from './dto/venda-coleta.dto';
import { excecaoDaViolacao, naoEncontrado, referenciaInvalida } from './erros';
import { avaliarCorrecaoNf } from './regras/correcao-nf.regras';
import { avaliarRetornoCheia } from './regras/retorno-cheia.regras';
import {
  avaliarCacambaQueChega,
  avaliarRetornoCompradora,
  avaliarSubstituicao,
  type FixaNaBaia,
} from './regras/retorno-compradora.regras';
import { validarSaidaVazia } from './regras/saida-vazia.regras';
import { avaliarVendaColeta } from './regras/venda-coleta.regras';

type Transacao = Parameters<Parameters<Database['transaction']>[0]>[0];

const localOrigem = alias(locais, 'local_origem');
const localDestino = alias(locais, 'local_destino');
const materialNaColeta = alias(materiais, 'material_na_coleta');
const localDaFixa = alias(locais, 'local_da_fixa');

@Injectable()
export class MovimentacoesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly cacambasService: CacambasService,
    private readonly config: ConfigService,
  ) {}

  private consulta() {
    return this.db
      .select({
        id: movimentacoes.id,
        tipoOperacao: movimentacoes.tipoOperacao,
        dataHora: movimentacoes.dataHora,
        criadoEm: movimentacoes.criadoEm,
        cacamba: { id: cacambas.id, numero: cacambas.numero },
        localOrigem: { id: localOrigem.id, nome: localOrigem.nome },
        localDestino: { id: localDestino.id, nome: localDestino.nome },
        subcontratada: { id: subcontratadas.id, nome: subcontratadas.nome },
        material: { id: materiais.id, nome: materiais.nome },
        usuario: { id: usuarios.id, nome: usuarios.nome },
        motorista: movimentacoes.motorista,
        taraKg: movimentacoes.taraKg,
        pesoBrutoKg: movimentacoes.pesoBrutoKg,
        pesoLiquidoKg: movimentacoes.pesoLiquidoKg,
        numeroNf: movimentacoes.numeroNf,
        pesoNfKg: movimentacoes.pesoNfKg,
        divergenciaPercentual: movimentacoes.divergenciaPercentual,
        justificativa: movimentacoes.justificativa,
        grupoTrocaId: movimentacoes.grupoTrocaId,
        observacao: movimentacoes.observacao,
      })
      .from(movimentacoes)
      .innerJoin(cacambas, eq(movimentacoes.cacambaId, cacambas.id))
      .innerJoin(usuarios, eq(movimentacoes.usuarioId, usuarios.id))
      .leftJoin(localOrigem, eq(movimentacoes.localOrigemId, localOrigem.id))
      .leftJoin(localDestino, eq(movimentacoes.localDestinoId, localDestino.id))
      .leftJoin(subcontratadas, eq(movimentacoes.subcontratadaId, subcontratadas.id))
      .leftJoin(materiais, eq(movimentacoes.materialId, materiais.id));
  }

  listar(f: ListarMovimentacoesQuery) {
    return this.consulta()
      .where(
        and(
          f.cacambaId ? eq(movimentacoes.cacambaId, f.cacambaId) : undefined,
          f.subcontratadaId ? eq(movimentacoes.subcontratadaId, f.subcontratadaId) : undefined,
          f.tipoOperacao ? eq(movimentacoes.tipoOperacao, f.tipoOperacao) : undefined,
        ),
      )
      .orderBy(desc(movimentacoes.dataHora), desc(movimentacoes.criadoEm), desc(movimentacoes.id))
      .limit(f.limite ?? LIMITE_PADRAO)
      .offset(f.deslocamento ?? 0);
  }

  private async buscarPorId(id: string) {
    const [linha] = await this.consulta().where(eq(movimentacoes.id, id));
    return linha;
  }

  async registrarSaidaVazia(dto: SaidaVaziaDto, usuarioId: number, agora = new Date()) {
    const dataHora = dto.dataHora ? new Date(dto.dataHora) : agora;

    const movimentacaoId = await this.db.transaction(async (tx) => {
      const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId)).for('update');
      if (!cacamba) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${dto.cacambaId} não encontrada.`);
      }

      const [subcontratada] = await tx.select().from(subcontratadas).where(eq(subcontratadas.id, dto.subcontratadaId));
      if (!subcontratada) {
        throw referenciaInvalida(
          'SUBCONTRATADA_NAO_ENCONTRADA',
          `Subcontratada ${dto.subcontratadaId} não encontrada.`,
        );
      }

      const [achado] = await tx
        .select({ material: materiais, compradora: compradoras })
        .from(materiais)
        .innerJoin(compradoras, eq(materiais.compradoraId, compradoras.id))
        .where(eq(materiais.id, dto.materialId));
      if (!achado) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${dto.materialId} não encontrado.`);
      }

      const [atual] =
        cacamba.subcontratadaId === null
          ? []
          : await tx
              .select({ nome: subcontratadas.nome })
              .from(subcontratadas)
              .where(eq(subcontratadas.id, cacamba.subcontratadaId));

      const [{ ultima }] = await tx
        .select({ ultima: max(movimentacoes.dataHora) })
        .from(movimentacoes)
        .where(eq(movimentacoes.cacambaId, cacamba.id));

      const violacao = validarSaidaVazia({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          perfilUso: cacamba.perfilUso,
          statusCarga: cacamba.statusCarga,
          proprietarioId: cacamba.proprietarioId,
          subcontratadaAtual: atual ?? null,
        },
        subcontratada: { nome: subcontratada.nome, ativo: subcontratada.ativo },
        material: {
          nome: achado.material.nome,
          ativo: achado.material.ativo,
          permitePoli: achado.material.permitePoli,
          compradora: {
            nome: achado.compradora.nome,
            ativo: achado.compradora.ativo,
            transportadoraId: achado.compradora.transportadoraId,
          },
        },
        agora,
        dataHora,
        dataUltimaMovimentacao: ultima,
      });
      if (violacao) throw excecaoDaViolacao(violacao);

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tipoOperacao: 'SAIDA_VAZIA',
          dataHora,
          cacambaId: cacamba.id,
          localOrigemId: cacamba.localId,
          subcontratadaId: subcontratada.id,
          materialId: achado.material.id,
          usuarioId,
          motorista: dto.motorista ?? null,
          taraKg: dto.taraKg == null ? cacamba.taraPadraoKg : dto.taraKg.toFixed(2),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await tx
        .update(cacambas)
        .set({
          localId: null,
          subcontratadaId: subcontratada.id,
          statusCarga: 'EM_ENCHIMENTO',
          materialAtualId: achado.material.id,
          dataAtualizacao: dataHora,
          versaoBackend: sql`${cacambas.versaoBackend} + 1`,
        })
        .where(eq(cacambas.id, cacamba.id));

      return criada.id;
    });

    const [movimentacao, cacamba] = await Promise.all([
      this.buscarPorId(movimentacaoId),
      this.cacambasService.buscarPorId(dto.cacambaId),
    ]);
    return { movimentacao, cacamba };
  }

  async registrarRetornoCheia(dto: RetornoCheiaDto, usuarioId: number, agora = new Date()) {
    const dataHora = dto.dataHora ? new Date(dto.dataHora) : agora;
    const toleranciaPercent = Number(this.config.getOrThrow('TOLERANCIA_PESO_PERCENT'));

    const { movimentacaoId, avisos } = await this.db.transaction(async (tx) => {
      // Mesma trava da saída: lançamentos simultâneos para a mesma caçamba esperam um ao outro.
      const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId)).for('update');
      if (!cacamba) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${dto.cacambaId} não encontrada.`);
      }

      // o material do retorno é o informado ou, sem ele, o da saída (`??` cobre undefined e null)
      const materialId = dto.materialId ?? cacamba.materialAtualId;
      const material = materialId == null ? null : await this.buscarMaterial(tx, materialId);
      if (materialId != null && !material) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${materialId} não encontrado.`);
      }

      const [materialAtual] =
        cacamba.materialAtualId === null
          ? []
          : await tx
              .select({ id: materiais.id, nome: materiais.nome })
              .from(materiais)
              .where(eq(materiais.id, cacamba.materialAtualId));

      const [subcontratadaAtual] =
        cacamba.subcontratadaId === null
          ? []
          : await tx
              .select({ nome: subcontratadas.nome })
              .from(subcontratadas)
              .where(eq(subcontratadas.id, cacamba.subcontratadaId));

      let informado: typeof locais.$inferSelect | null = null;
      if (dto.localDestinoId != null) {
        [informado = null] = await tx.select().from(locais).where(eq(locais.id, dto.localDestinoId));
        if (!informado) {
          throw referenciaInvalida('LOCAL_NAO_ENCONTRADO', `Local ${dto.localDestinoId} não encontrado.`);
        }
      }
      // só serve de destino padrão quando nenhum local foi escolhido
      const mistosAtivos =
        dto.localDestinoId != null
          ? []
          : await tx
              .select()
              .from(locais)
              .where(and(eq(locais.funcao, 'MISTO'), eq(locais.ativo, true)));

      const [{ ultima }] = await tx
        .select({ ultima: max(movimentacoes.dataHora) })
        .from(movimentacoes)
        .where(eq(movimentacoes.cacambaId, cacamba.id));

      // a tara fica gravada na movimentação: mudar o cadastro depois não altera o histórico
      const taraKg = dto.taraKg == null ? cacamba.taraPadraoKg : dto.taraKg.toFixed(2);

      const avaliacao = avaliarRetornoCheia({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          statusCarga: cacamba.statusCarga,
          proprietarioId: cacamba.proprietarioId,
          subcontratadaAtual: subcontratadaAtual ?? null,
          materialAtual: materialAtual ?? null,
        },
        material,
        pesagem: { pesoBrutoKg: dto.pesoBrutoKg, taraKg: Number(taraKg), pesoNfKg: dto.pesoNfKg },
        justificativa: dto.justificativa ?? null,
        local: { informado, mistosAtivos },
        toleranciaPercent,
        agora,
        dataHora,
        dataUltimaMovimentacao: ultima,
      });
      if (avaliacao.violacao) throw excecaoDaViolacao(avaliacao.violacao);
      const r = avaliacao.resultado;

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tipoOperacao: 'RETORNO_CHEIA',
          dataHora,
          cacambaId: cacamba.id,
          localOrigemId: null,
          localDestinoId: r.localDestinoId,
          subcontratadaId: cacamba.subcontratadaId,
          materialId: r.materialId,
          usuarioId,
          motorista: dto.motorista ?? null,
          taraKg,
          pesoBrutoKg: dto.pesoBrutoKg.toFixed(2),
          pesoLiquidoKg: r.pesoLiquidoKg.toFixed(2),
          numeroNf: dto.numeroNf,
          pesoNfKg: dto.pesoNfKg.toFixed(2),
          divergenciaPercentual: r.divergenciaPercentual.toFixed(2),
          justificativa: dto.justificativa ?? null,
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await tx
        .update(cacambas)
        .set({
          localId: r.localDestinoId,
          subcontratadaId: null,
          statusCarga: 'CHEIA_P_VENDA',
          materialAtualId: r.materialId,
          bloqueada: r.bloqueada,
          dataAtualizacao: dataHora,
          versaoBackend: sql`${cacambas.versaoBackend} + 1`,
        })
        .where(eq(cacambas.id, cacamba.id));

      return { movimentacaoId: criada.id, avisos: r.avisos };
    });

    const [movimentacao, cacamba] = await Promise.all([
      this.buscarPorId(movimentacaoId),
      this.cacambasService.buscarPorId(dto.cacambaId),
    ]);
    return { movimentacao, cacamba, avisos };
  }

  private async buscarMaterial(tx: Transacao, id: number) {
    const [achado] = await tx
      .select({ material: materiais, compradora: compradoras })
      .from(materiais)
      .innerJoin(compradoras, eq(materiais.compradoraId, compradoras.id))
      .where(eq(materiais.id, id));
    return achado
      ? {
          id: achado.material.id,
          nome: achado.material.nome,
          ativo: achado.material.ativo,
          permitePoli: achado.material.permitePoli,
          compradora: {
            nome: achado.compradora.nome,
            ativo: achado.compradora.ativo,
            transportadoraId: achado.compradora.transportadoraId,
          },
        }
      : null;
  }

  async registrarCorrecaoNf(dto: CorrecaoNfDto, usuarioId: number, agora = new Date()) {
    const dataHora = dto.dataHora ? new Date(dto.dataHora) : agora;
    const toleranciaPercent = Number(this.config.getOrThrow('TOLERANCIA_PESO_PERCENT'));

    const { movimentacaoId, avisos } = await this.db.transaction(async (tx) => {
      const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId)).for('update');
      if (!cacamba) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${dto.cacambaId} não encontrada.`);
      }

      const origem = cacamba.bloqueada ? await this.buscarOrigemDaNf(tx, cacamba.id) : null;

      const [{ ultima }] = await tx
        .select({ ultima: max(movimentacoes.dataHora) })
        .from(movimentacoes)
        .where(eq(movimentacoes.cacambaId, cacamba.id));

      const avaliacao = avaliarCorrecaoNf({
        cacamba: {
          numero: cacamba.numero,
          statusCarga: cacamba.statusCarga,
          bloqueada: cacamba.bloqueada,
        },
        origem,
        correcao: { numeroNf: dto.numeroNf ?? null, pesoNfKg: dto.pesoNfKg ?? null },
        justificativa: dto.justificativa ?? null,
        toleranciaPercent,
        agora,
        dataHora,
        dataUltimaMovimentacao: ultima,
      });
      if (avaliacao.violacao) throw excecaoDaViolacao(avaliacao.violacao);
      const r = avaliacao.resultado;
      const { subcontratadaId, taraKg } = origem!;

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tipoOperacao: 'CORRECAO_NF',
          dataHora,
          cacambaId: cacamba.id,
          subcontratadaId,
          materialId: cacamba.materialAtualId,
          usuarioId,
          taraKg: taraKg.toFixed(2),
          numeroNf: r.numeroNf,
          pesoNfKg: r.pesoNfKg.toFixed(2),
          divergenciaPercentual: r.divergenciaPercentual.toFixed(2),
          justificativa: dto.justificativa ?? null,
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await tx
        .update(cacambas)
        .set({
          bloqueada: r.bloqueada,
          dataAtualizacao: dataHora,
          versaoBackend: sql`${cacambas.versaoBackend} + 1`,
        })
        .where(eq(cacambas.id, cacamba.id));

      return { movimentacaoId: criada.id, avisos: r.avisos };
    });

    const [movimentacao, cacamba] = await Promise.all([
      this.buscarPorId(movimentacaoId),
      this.cacambasService.buscarPorId(dto.cacambaId),
    ]);
    return { movimentacao, cacamba, avisos };
  }

  private async buscarOrigemDaNf(tx: Transacao, cacambaId: number) {
    const ultimaDoTipo = async (tipos: (typeof movimentacoes.$inferSelect.tipoOperacao)[]) => {
      const [achada] = await tx
        .select()
        .from(movimentacoes)
        .where(and(eq(movimentacoes.cacambaId, cacambaId), inArray(movimentacoes.tipoOperacao, tipos)))
        .orderBy(desc(movimentacoes.dataHora), desc(movimentacoes.criadoEm), desc(movimentacoes.id))
        .limit(1);
      return achada;
    };
    const retorno = await ultimaDoTipo(['RETORNO_CHEIA']);
    const vigente = await ultimaDoTipo(['RETORNO_CHEIA', 'CORRECAO_NF']);
    if (
      !retorno ||
      !vigente ||
      retorno.pesoBrutoKg === null ||
      vigente.numeroNf === null ||
      vigente.pesoNfKg === null
    ) {
      return null;
    }
    return {
      subcontratadaId: retorno.subcontratadaId,
      pesoBrutoKg: Number(retorno.pesoBrutoKg),
      taraKg: Number(retorno.taraKg),
      numeroNf: vigente.numeroNf,
      pesoNfKg: Number(vigente.pesoNfKg),
    };
  }

  async registrarVendaColeta(dto: VendaColetaDto, usuarioId: number, agora = new Date()) {
    const dataHora = dto.dataHora ? new Date(dto.dataHora) : agora;

    const { movimentacaoId, avisos } = await this.db.transaction(async (tx) => {
      const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId)).for('update');
      if (!cacamba) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${dto.cacambaId} não encontrada.`);
      }

      const material = await this.buscarMaterial(tx, dto.materialId);
      if (!material) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${dto.materialId} não encontrado.`);
      }

      const [naColeta = null] = await tx
        .select({ id: materialNaColeta.id, nome: materialNaColeta.nome })
        .from(materiais)
        .innerJoin(materialNaColeta, eq(materiais.materialNaColetaId, materialNaColeta.id))
        .where(eq(materiais.id, material.id));

      const [materialAtual] =
        cacamba.materialAtualId === null
          ? []
          : await tx
              .select({ id: materiais.id, nome: materiais.nome })
              .from(materiais)
              .where(eq(materiais.id, cacamba.materialAtualId));

      const [subcontratadaAtual] =
        cacamba.subcontratadaId === null
          ? []
          : await tx
              .select({ nome: subcontratadas.nome })
              .from(subcontratadas)
              .where(eq(subcontratadas.id, cacamba.subcontratadaId));

      let informado: typeof locais.$inferSelect | null = null;
      if (dto.localDestinoId != null) {
        [informado = null] = await tx.select().from(locais).where(eq(locais.id, dto.localDestinoId));
        if (!informado) {
          throw referenciaInvalida('LOCAL_NAO_ENCONTRADO', `Local ${dto.localDestinoId} não encontrado.`);
        }
      }
      const foraDeOperacaoAtivos =
        dto.localDestinoId != null
          ? []
          : await tx
              .select()
              .from(locais)
              .where(and(eq(locais.funcao, 'FORA_OPERACAO'), eq(locais.ativo, true)));

      const [{ ultima }] = await tx
        .select({ ultima: max(movimentacoes.dataHora) })
        .from(movimentacoes)
        .where(eq(movimentacoes.cacambaId, cacamba.id));

      const taraKg = dto.taraKg == null ? cacamba.taraPadraoKg : dto.taraKg.toFixed(2);

      const avaliacao = avaliarVendaColeta({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          perfilUso: cacamba.perfilUso,
          statusCarga: cacamba.statusCarga,
          bloqueada: cacamba.bloqueada,
          proprietarioId: cacamba.proprietarioId,
          subcontratadaAtual: subcontratadaAtual ?? null,
          materialAtual: materialAtual ?? null,
        },
        material,
        materialNaColeta: naColeta,
        pesagem: { pesoBrutoKg: dto.pesoBrutoKg, taraKg: Number(taraKg) },
        numeroNf: dto.numeroNf ?? null,
        local: { informado, foraDeOperacaoAtivos },
        agora,
        dataHora,
        dataUltimaMovimentacao: ultima,
      });
      if (avaliacao.violacao) throw excecaoDaViolacao(avaliacao.violacao);
      const r = avaliacao.resultado;

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tipoOperacao: 'VENDA_COLETA',
          dataHora,
          cacambaId: cacamba.id,
          localOrigemId: cacamba.localId, // a regra só aceita caçamba que está num local do pátio
          localDestinoId: r.localDestinoId,
          materialId: r.materialId, // já com o nome de venda, se houver
          usuarioId,
          motorista: dto.motorista ?? null,
          taraKg,
          pesoBrutoKg: dto.pesoBrutoKg.toFixed(2),
          pesoLiquidoKg: r.pesoLiquidoKg.toFixed(2),
          numeroNf: dto.numeroNf ?? null, // nulo = NF pendente
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await tx
        .update(cacambas)
        .set({
          localId: r.localDestinoId,
          statusCarga: 'COLETADA',
          materialAtualId: null, // a caçamba só fica sem material quando é coletada
          dataAtualizacao: dataHora,
          versaoBackend: sql`${cacambas.versaoBackend} + 1`,
        })
        .where(eq(cacambas.id, cacamba.id));

      return { movimentacaoId: criada.id, avisos: r.avisos };
    });

    const [movimentacao, cacamba] = await Promise.all([
      this.buscarPorId(movimentacaoId),
      this.cacambasService.buscarPorId(dto.cacambaId),
    ]);
    return { movimentacao, cacamba, avisos };
  }

  async registrarRetornoCompradora(dto: RetornoCompradoraDto, usuarioId: number, agora = new Date()) {
    const dataHora = dto.dataHora ? new Date(dto.dataHora) : agora;

    const { movimentacaoId, troca, avisos } = await this.db.transaction(async (tx) => {
      const [previa] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId));
      if (!previa) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${dto.cacambaId} não encontrada.`);
      }

      // a somente-fixa sem substituída nem local informados: o sistema escolhe se houver uma única fixa possível
      let substituidaId = dto.cacambaSubstituidaId ?? null;
      let escolhidaPeloSistema = false;
      if (
        substituidaId === null &&
        dto.localDestinoId == null &&
        previa.perfilUso === 'SOMENTE_FIXA' &&
        previa.statusCarga === 'COLETADA'
      ) {
        const possiveis = (await this.carregarFixas(tx, this.emBaia())).filter(
          (fixa) => avaliarSubstituicao(previa, fixa) === null,
        );
        if (possiveis.length === 1) {
          substituidaId = possiveis[0].id;
          escolhidaPeloSistema = true;
        }
      }
      const ids = [...new Set([dto.cacambaId, ...(substituidaId === null ? [] : [substituidaId])])];
      await tx
        .select({ id: cacambas.id })
        .from(cacambas)
        .where(inArray(cacambas.id, ids))
        .orderBy(asc(cacambas.id))
        .for('update');

      const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId));
      if (!cacamba) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${dto.cacambaId} não encontrada.`);
      }

      const [fixa = null] = substituidaId === null ? [] : await this.carregarFixas(tx, eq(cacambas.id, substituidaId));
      if (substituidaId !== null && !fixa) {
        throw referenciaInvalida(
          'CACAMBA_SUBSTITUIDA_NAO_ENCONTRADA',
          `Caçamba substituída ${substituidaId} não encontrada.`,
        );
      }

      let informado: typeof locais.$inferSelect | null = null;
      if (dto.localDestinoId != null) {
        [informado = null] = await tx.select().from(locais).where(eq(locais.id, dto.localDestinoId));
        if (!informado) {
          throw referenciaInvalida('LOCAL_NAO_ENCONTRADO', `Local ${dto.localDestinoId} não encontrado.`);
        }
      }
      const vaziasAtivos =
        dto.localDestinoId != null || fixa
          ? []
          : await tx
              .select()
              .from(locais)
              .where(and(eq(locais.funcao, 'VAZIAS_GIRO'), eq(locais.ativo, true)));

      const ultimaDe = async (id: number) => {
        const [{ ultima }] = await tx
          .select({ ultima: max(movimentacoes.dataHora) })
          .from(movimentacoes)
          .where(eq(movimentacoes.cacambaId, id));
        return ultima;
      };

      const avaliacao = avaliarRetornoCompradora({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          perfilUso: cacamba.perfilUso,
          statusCarga: cacamba.statusCarga,
          proprietarioId: cacamba.proprietarioId,
        },
        substituida: fixa ? { fixa, escolhidaPeloSistema, dataUltimaMovimentacao: await ultimaDe(fixa.id) } : null,
        local: { informado, vaziasAtivos },
        agora,
        dataHora,
        dataUltimaMovimentacao: await ultimaDe(cacamba.id),
      });
      if (avaliacao.violacao) throw excecaoDaViolacao(avaliacao.violacao);
      const r = avaliacao.resultado;
      const grupoTrocaId = r.troca ? randomUUID() : null;
      const materialId = r.troca ? r.materialId : null; // de volta às vazias, a caçamba segue sem material

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tipoOperacao: 'RETORNO_COMPRADORA',
          dataHora,
          cacambaId: cacamba.id,
          localOrigemId: cacamba.localId, // a coletada está sempre no local fora de operação
          localDestinoId: r.localDestinoId,
          materialId,
          usuarioId,
          motorista: dto.motorista ?? null,
          taraKg: cacamba.taraPadraoKg, // não há pesagem na volta: vale a tara cadastrada
          grupoTrocaId,
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await tx
        .update(cacambas)
        .set({
          localId: r.localDestinoId,
          statusCarga: r.troca ? 'EM_ENCHIMENTO' : 'VAZIA',
          materialAtualId: materialId,
          dataAtualizacao: dataHora,
          versaoBackend: sql`${cacambas.versaoBackend} + 1`,
        })
        .where(eq(cacambas.id, cacamba.id));

      if (!r.troca) return { movimentacaoId: criada.id, troca: null, avisos: r.avisos };

      const [daTroca] = await tx
        .insert(movimentacoes)
        .values({
          tipoOperacao: 'TROCA_FIXA',
          dataHora,
          cacambaId: r.substituidaId,
          localOrigemId: r.localDestinoId,
          localDestinoId: r.localDestinoId,
          materialId: r.materialId,
          usuarioId,
          taraKg: fixa!.taraPadraoKg,
          grupoTrocaId,
        })
        .returning({ id: movimentacoes.id });

      await tx
        .update(cacambas)
        .set({
          statusCarga: 'CHEIA_P_VENDA',
          dataAtualizacao: dataHora,
          versaoBackend: sql`${cacambas.versaoBackend} + 1`,
        })
        .where(eq(cacambas.id, r.substituidaId));

      return {
        movimentacaoId: criada.id,
        troca: { movimentacaoId: daTroca.id, cacambaId: r.substituidaId },
        avisos: r.avisos,
      };
    });

    const [movimentacao, cacamba, substituida] = await Promise.all([
      this.buscarPorId(movimentacaoId),
      this.cacambasService.buscarPorId(dto.cacambaId),
      troca
        ? Promise.all([this.buscarPorId(troca.movimentacaoId), this.cacambasService.buscarPorId(troca.cacambaId)]).then(
            ([m, c]) => ({ movimentacao: m, cacamba: c }),
          )
        : null,
    ]);
    return { movimentacao, cacamba, avisos, substituida };
  }

  async listarFixasSubstituiveis(cacambaId: number) {
    const ids = await this.db.transaction(async (tx) => {
      const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, cacambaId));
      if (!cacamba) {
        throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${cacambaId} não encontrada.`);
      }
      const violacao = avaliarCacambaQueChega(cacamba);
      if (violacao) throw excecaoDaViolacao(violacao);
      return (await this.carregarFixas(tx, this.emBaia()))
        .filter((fixa) => avaliarSubstituicao(cacamba, fixa) === null)
        .map((fixa) => fixa.id);
    });
    return this.cacambasService.listarPorIds(ids);
  }

  private emBaia() {
    return and(eq(cacambas.statusCarga, 'EM_ENCHIMENTO'), isNotNull(cacambas.localId));
  }

  private async carregarFixas(tx: Transacao, filtro: SQL | undefined) {
    const linhas = await tx
      .select({
        cacamba: cacambas,
        local: localDaFixa,
        subcontratada: { nome: subcontratadas.nome },
        material: materiais,
        compradora: compradoras,
      })
      .from(cacambas)
      .leftJoin(localDaFixa, eq(cacambas.localId, localDaFixa.id))
      .leftJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
      .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
      .leftJoin(compradoras, eq(materiais.compradoraId, compradoras.id))
      .where(filtro);
    return linhas.map(
      ({
        cacamba,
        local,
        subcontratada,
        material,
        compradora,
      }): FixaNaBaia & {
        taraPadraoKg: string;
      } => ({
        id: cacamba.id,
        numero: cacamba.numero,
        tipoRecipiente: cacamba.tipoRecipiente,
        perfilUso: cacamba.perfilUso,
        statusCarga: cacamba.statusCarga,
        taraPadraoKg: cacamba.taraPadraoKg,
        subcontratadaAtual: subcontratada,
        local: local && { id: local.id, nome: local.nome, ativo: local.ativo, funcao: local.funcao },
        material: material &&
          compradora && {
            id: material.id,
            nome: material.nome,
            ativo: material.ativo,
            permitePoli: material.permitePoli,
            compradora: {
              nome: compradora.nome,
              ativo: compradora.ativo,
              transportadoraId: compradora.transportadoraId,
            },
          },
      }),
    );
  }
}
