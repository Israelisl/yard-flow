import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  max,
  ne,
  not,
  notExists,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { chaveReutilizada, travarChave } from '../../common/idempotencia';
import {
  cacambas,
  compradoras,
  configuracoesEmpresa,
  locais,
  materiais,
  movimentacoes,
  programacoesColeta,
  subcontratadas,
  usuarios,
  type EnvioIdempotente,
  type EstadoAnteriorCacamba,
} from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CacambasService } from '../cacambas/cacambas.service';
import { STATUS_POR_FUNCAO } from '../locais/locais.service';
import { SheetsMirrorService } from '../integracoes/sheets/sheets-mirror.service';
import { CorrecaoNfDto } from './dto/correcao-nf.dto';
import { EstornoDto } from './dto/estorno.dto';
import {
  type ExportarMovimentacoesQuery,
  LIMITE_PADRAO,
  ListarMovimentacoesQuery,
} from './dto/listar-movimentacoes.query';
import { MovimentacaoInternaDto } from './dto/movimentacao-interna.dto';
import { CorrigirNfVendaDto, PreencherNfVendaDto } from './dto/preencher-nf-venda.dto';
import { RetornoCheiaDto } from './dto/retorno-cheia.dto';
import { RetornoCompradoraDto } from './dto/retorno-compradora.dto';
import { SaidaVaziaDto } from './dto/saida-vazia.dto';
import { VendaColetaDto } from './dto/venda-coleta.dto';
import { excecaoDaViolacao, naoEncontrado, referenciaInvalida } from './erros';
import { avaliarCorrecaoNf } from './regras/correcao-nf.regras';
import { validarMovimentacaoInterna } from './regras/movimentacao-interna.regras';
import { avaliarRetornoCheia } from './regras/retorno-cheia.regras';
import {
  avaliarCacambaQueChega,
  avaliarRetornoCompradora,
  avaliarSubstituicao,
  type FixaNaBaia,
} from './regras/retorno-compradora.regras';
import { validarSaidaVazia } from './regras/saida-vazia.regras';
import { estado, regra } from './regras/tipos';
import { avaliarVendaColeta } from './regras/venda-coleta.regras';

interface Gravada {
  movimentacaoId: string;
  cacambaId: number;
  avisos?: EnvioIdempotente['avisos'];
  par?: EnvioIdempotente['par'];
}

const localOrigem = alias(locais, 'local_origem');
const localDestino = alias(locais, 'local_destino');
const materialNaColeta = alias(materiais, 'material_na_coleta');
const localDaFixa = alias(locais, 'local_da_fixa');
const usuarioNfPreenchida = alias(usuarios, 'usuario_nf_preenchida');
const estornoRelacionado = alias(movimentacoes, 'estorno_relacionado');

@Injectable()
export class MovimentacoesService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly cacambasService: CacambasService,
    private readonly config: ConfigService,
    private readonly auditoria: AuditoriaService,
    @Optional() private readonly sheetsMirror?: SheetsMirrorService,
  ) {}

  private estornoDaLinha(tx: Transacao) {
    return tx
      .select({ id: estornoRelacionado.id })
      .from(estornoRelacionado)
      .where(eq(estornoRelacionado.estornaMovimentacaoId, movimentacoes.id));
  }

  /** Mesmo critério do card "NF de venda" do painel: a lista precisa mostrar o que ele contou. */
  private vendaSemNf(tx: Transacao) {
    return and(
      eq(movimentacoes.tipoOperacao, 'VENDA_COLETA'),
      isNull(movimentacoes.numeroNf),
      notExists(this.estornoDaLinha(tx)),
    )!;
  }

  private consulta(tx: Transacao) {
    return tx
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
        nfPreenchidaPor: { id: usuarioNfPreenchida.id, nome: usuarioNfPreenchida.nome },
        nfPreenchidaEm: movimentacoes.nfPreenchidaEm,
        pesoNfKg: movimentacoes.pesoNfKg,
        divergenciaPercentual: movimentacoes.divergenciaPercentual,
        justificativa: movimentacoes.justificativa,
        grupoTrocaId: movimentacoes.grupoTrocaId,
        estornaMovimentacaoId: movimentacoes.estornaMovimentacaoId,
        estornada: sql<boolean>`${exists(this.estornoDaLinha(tx))}`,
        observacao: movimentacoes.observacao,
      })
      .from(movimentacoes)
      .innerJoin(cacambas, eq(movimentacoes.cacambaId, cacambas.id))
      .innerJoin(usuarios, eq(movimentacoes.usuarioId, usuarios.id))
      .leftJoin(localOrigem, eq(movimentacoes.localOrigemId, localOrigem.id))
      .leftJoin(localDestino, eq(movimentacoes.localDestinoId, localDestino.id))
      .leftJoin(subcontratadas, eq(movimentacoes.subcontratadaId, subcontratadas.id))
      .leftJoin(materiais, eq(movimentacoes.materialId, materiais.id))
      .leftJoin(usuarioNfPreenchida, eq(movimentacoes.nfPreenchidaPorId, usuarioNfPreenchida.id));
  }

  listar(f: ListarMovimentacoesQuery & Partial<Pick<ExportarMovimentacoesQuery, 'de' | 'ate'>>) {
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(
          and(
            f.cacambaId ? eq(movimentacoes.cacambaId, f.cacambaId) : undefined,
            f.subcontratadaId ? eq(movimentacoes.subcontratadaId, f.subcontratadaId) : undefined,
            f.tipoOperacao ? eq(movimentacoes.tipoOperacao, f.tipoOperacao) : undefined,
            f.nfPendente === undefined ? undefined : f.nfPendente ? this.vendaSemNf(tx) : not(this.vendaSemNf(tx)),
            f.de
              ? sql`${movimentacoes.dataHora} >= ${f.de}::date::timestamp at time zone 'America/Sao_Paulo'`
              : undefined,
            f.ate
              ? sql`${movimentacoes.dataHora} < (${f.ate}::date + 1)::timestamp at time zone 'America/Sao_Paulo'`
              : undefined,
          ),
        )
        .orderBy(desc(movimentacoes.dataHora), desc(movimentacoes.criadoEm), desc(movimentacoes.id))
        .limit(f.limite ?? LIMITE_PADRAO)
        .offset(f.deslocamento ?? 0),
    );
  }

  /**
   * Grava e monta a resposta na mesma transação: erro na leitura desfaz o lançamento, em vez de responder erro
   * com ele já gravado. Com chave de idempotência, repetir o envio devolve o que o primeiro gravou.
   */
  private async lancar(
    operacao: string,
    pedido: { dto: object; usuarioId: number; chave?: string },
    gravar: (tx: Transacao) => Promise<Gravada>,
  ) {
    const { repetido, ...resultado } = await this.tenantDb.emTransacao(async (tx) => {
      const { chave } = pedido;
      if (!chave) return { ...(await this.montarResultado(tx, await gravar(tx))), repetido: false };

      const hash = createHash('sha256')
        .update(JSON.stringify([operacao, pedido.usuarioId, pedido.dto]))
        .digest('hex');
      await travarChave(tx, chave);
      const [anterior] = await tx
        .select({ id: movimentacoes.id, cacambaId: movimentacoes.cacambaId, envio: movimentacoes.envioIdempotente })
        .from(movimentacoes)
        .where(eq(movimentacoes.chaveIdempotencia, chave));
      if (anterior) {
        if (anterior.envio?.hash !== hash) throw chaveReutilizada();
        const gravada = { movimentacaoId: anterior.id, cacambaId: anterior.cacambaId, ...anterior.envio };
        return { ...(await this.montarResultado(tx, gravada)), repetido: true };
      }

      const gravada = await gravar(tx);
      await tx
        .update(movimentacoes)
        .set({
          chaveIdempotencia: chave,
          envioIdempotente: { hash, avisos: gravada.avisos ?? [], par: gravada.par ?? null },
        })
        .where(eq(movimentacoes.id, gravada.movimentacaoId));
      return { ...(await this.montarResultado(tx, gravada)), repetido: false };
    });

    if (!repetido) {
      this.sheetsMirror?.espelharAsync(resultado.movimentacao);
      if (resultado.par) this.sheetsMirror?.espelharAsync(resultado.par.movimentacao);
    }
    return resultado;
  }

  private async montarResultado(tx: Transacao, g: Gravada) {
    const carregar = async (movimentacaoId: string, cacambaId: number) => {
      const [movimentacao] = await this.consulta(tx).where(eq(movimentacoes.id, movimentacaoId));
      return { movimentacao, cacamba: await this.cacambasService.buscarNaTransacao(tx, cacambaId) };
    };
    return {
      ...(await carregar(g.movimentacaoId, g.cacambaId)),
      avisos: g.avisos ?? [],
      par: g.par ? await carregar(g.par.movimentacaoId, g.par.cacambaId) : null,
    };
  }

  async registrarSaidaVazia(dto: SaidaVaziaDto, usuarioId: number, agora = new Date(), chave?: string) {
    const dataHora = this.resolverDataHora(dto.dataHora, agora);

    const { movimentacao, cacamba } = await this.lancar('SAIDA_VAZIA', { dto, usuarioId, chave }, async (tx) => {
      const cacamba = await this.buscarCacambaComTrava(tx, dto.cacambaId);

      const [subcontratada] = await tx
        .select()
        .from(subcontratadas)
        .where(eq(subcontratadas.id, dto.subcontratadaId))
        .for('share');
      if (!subcontratada) {
        throw referenciaInvalida(
          'SUBCONTRATADA_NAO_ENCONTRADA',
          `Subcontratada ${dto.subcontratadaId} não encontrada.`,
        );
      }

      const material = await this.buscarMaterial(tx, dto.materialId);
      if (!material) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${dto.materialId} não encontrado.`);
      }

      const subcontratadaAtual = await this.buscarSubcontratadaAtual(tx, cacamba.subcontratadaId);
      const ultima = await this.buscarUltimaMovimentacao(tx, cacamba.id);

      const violacao = validarSaidaVazia({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          perfilUso: cacamba.perfilUso,
          statusCarga: cacamba.statusCarga,
          proprietarioId: cacamba.proprietarioId,
          subcontratadaAtual,
        },
        subcontratada: { nome: subcontratada.nome, ativo: subcontratada.ativo },
        material,
        agora,
        dataHora,
        dataUltimaMovimentacao: ultima,
      });
      if (violacao) throw excecaoDaViolacao(violacao);

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tenantId: cacamba.tenantId,
          tipoOperacao: 'SAIDA_VAZIA',
          dataHora,
          cacambaId: cacamba.id,
          localOrigemId: cacamba.localId,
          subcontratadaId: subcontratada.id,
          materialId: material.id,
          usuarioId,
          motorista: dto.motorista ?? null,
          taraKg: this.resolverTara(dto.taraKg, cacamba.taraPadraoKg),
          estadoAnteriorCacamba: this.snapshotCacamba(cacamba),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, cacamba.id, dataHora, {
        localId: null,
        subcontratadaId: subcontratada.id,
        statusCarga: 'EM_ENCHIMENTO',
        materialAtualId: material.id,
      });

      return { movimentacaoId: criada.id, cacambaId: cacamba.id };
    });
    return { movimentacao, cacamba };
  }

  async registrarRetornoCheia(dto: RetornoCheiaDto, usuarioId: number, agora = new Date(), chave?: string) {
    const dataHora = this.resolverDataHora(dto.dataHora, agora);

    const { par: _, ...resultado } = await this.lancar('RETORNO_CHEIA', { dto, usuarioId, chave }, async (tx) => {
      // Mesma trava da saída: lançamentos simultâneos para a mesma caçamba esperam um ao outro.
      const cacamba = await this.buscarCacambaComTrava(tx, dto.cacambaId);
      const toleranciaPercent = await this.lerTolerancia(tx);

      // o material do retorno é o informado ou, sem ele, o da saída (`??` cobre undefined e null)
      const materialId = dto.materialId ?? cacamba.materialAtualId;
      const material = materialId == null ? null : await this.buscarMaterial(tx, materialId);
      if (materialId != null && !material) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${materialId} não encontrado.`);
      }

      const materialAtual = await this.buscarMaterialAtual(tx, cacamba.materialAtualId);
      const subcontratadaAtual = await this.buscarSubcontratadaAtual(tx, cacamba.subcontratadaId);
      const informado = await this.buscarLocalInformado(tx, dto.localDestinoId);
      // só serve de destino padrão quando nenhum local foi escolhido
      const mistosAtivos = dto.localDestinoId != null ? [] : await this.listarLocaisAtivosPorFuncao(tx, 'MISTO');
      const ultima = await this.buscarUltimaMovimentacao(tx, cacamba.id);

      // a tara fica gravada na movimentação: mudar o cadastro depois não altera o histórico
      const taraKg = this.resolverTara(dto.taraKg, cacamba.taraPadraoKg);

      const avaliacao = avaliarRetornoCheia({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          statusCarga: cacamba.statusCarga,
          proprietarioId: cacamba.proprietarioId,
          subcontratadaAtual,
          materialAtual,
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
          tenantId: cacamba.tenantId,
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
          estadoAnteriorCacamba: this.snapshotCacamba(cacamba),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, cacamba.id, dataHora, {
        localId: r.localDestinoId,
        subcontratadaId: null,
        statusCarga: 'CHEIA_P_VENDA',
        materialAtualId: r.materialId,
        bloqueada: r.bloqueada,
      });

      return { movimentacaoId: criada.id, cacambaId: cacamba.id, avisos: r.avisos };
    });
    return resultado;
  }

  async registrarCorrecaoNf(dto: CorrecaoNfDto, usuarioId: number, agora = new Date(), chave?: string) {
    const dataHora = this.resolverDataHora(dto.dataHora, agora);

    const { par: _, ...resultado } = await this.lancar('CORRECAO_NF', { dto, usuarioId, chave }, async (tx) => {
      const cacamba = await this.buscarCacambaComTrava(tx, dto.cacambaId);
      const toleranciaPercent = await this.lerTolerancia(tx);
      const origem = cacamba.bloqueada ? await this.buscarOrigemDaNf(tx, cacamba.id) : null;
      const ultima = await this.buscarUltimaMovimentacao(tx, cacamba.id);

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
          tenantId: cacamba.tenantId,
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
          estadoAnteriorCacamba: this.snapshotCacamba(cacamba),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, cacamba.id, dataHora, { bloqueada: r.bloqueada });

      return { movimentacaoId: criada.id, cacambaId: cacamba.id, avisos: r.avisos };
    });
    return resultado;
  }

  async registrarVendaColeta(dto: VendaColetaDto, usuarioId: number, agora = new Date(), chave?: string) {
    const dataHora = this.resolverDataHora(dto.dataHora, agora);

    const { par: _, ...resultado } = await this.lancar('VENDA_COLETA', { dto, usuarioId, chave }, async (tx) => {
      const cacamba = await this.buscarCacambaComTrava(tx, dto.cacambaId);

      const material = await this.buscarMaterial(tx, dto.materialId);
      if (!material) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${dto.materialId} não encontrado.`);
      }

      const [naColeta = null] = await tx
        .select({ id: materialNaColeta.id, nome: materialNaColeta.nome })
        .from(materiais)
        .innerJoin(materialNaColeta, eq(materiais.materialNaColetaId, materialNaColeta.id))
        .where(eq(materiais.id, material.id));

      const materialAtual = await this.buscarMaterialAtual(tx, cacamba.materialAtualId);
      const subcontratadaAtual = await this.buscarSubcontratadaAtual(tx, cacamba.subcontratadaId);
      const informado = await this.buscarLocalInformado(tx, dto.localDestinoId);
      const foraDeOperacaoAtivos =
        dto.localDestinoId != null ? [] : await this.listarLocaisAtivosPorFuncao(tx, 'FORA_OPERACAO');
      const ultima = await this.buscarUltimaMovimentacao(tx, cacamba.id);

      const taraKg = this.resolverTara(dto.taraKg, cacamba.taraPadraoKg);

      const avaliacao = avaliarVendaColeta({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          perfilUso: cacamba.perfilUso,
          statusCarga: cacamba.statusCarga,
          bloqueada: cacamba.bloqueada,
          proprietarioId: cacamba.proprietarioId,
          subcontratadaAtual,
          materialAtual,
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
          tenantId: cacamba.tenantId,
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
          estadoAnteriorCacamba: this.snapshotCacamba(cacamba),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, cacamba.id, dataHora, {
        localId: r.localDestinoId,
        statusCarga: 'COLETADA',
        materialAtualId: null, // a caçamba só fica sem material quando é coletada
      });

      await tx
        .update(programacoesColeta)
        .set({ status: 'CONCLUIDA', concluidaPorMovimentacaoId: criada.id, atualizadoEm: dataHora })
        .where(and(eq(programacoesColeta.cacambaId, cacamba.id), eq(programacoesColeta.status, 'AGENDADA')));

      return { movimentacaoId: criada.id, cacambaId: cacamba.id, avisos: r.avisos };
    });
    return resultado;
  }

  async registrarRetornoCompradora(dto: RetornoCompradoraDto, usuarioId: number, agora = new Date(), chave?: string) {
    const dataHora = this.resolverDataHora(dto.dataHora, agora);

    const { par, ...resultado } = await this.lancar('RETORNO_COMPRADORA', { dto, usuarioId, chave }, async (tx) => {
      const previa = await this.buscarCacamba(tx, dto.cacambaId);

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

      const cacamba = await this.buscarCacamba(tx, dto.cacambaId);

      const [fixa = null] = substituidaId === null ? [] : await this.carregarFixas(tx, eq(cacambas.id, substituidaId));
      if (substituidaId !== null && !fixa) {
        throw referenciaInvalida(
          'CACAMBA_SUBSTITUIDA_NAO_ENCONTRADA',
          `Caçamba substituída ${substituidaId} não encontrada.`,
        );
      }

      const informado = await this.buscarLocalInformado(tx, dto.localDestinoId);
      const vaziasAtivos =
        dto.localDestinoId != null || fixa ? [] : await this.listarLocaisAtivosPorFuncao(tx, 'VAZIAS_GIRO');

      const avaliacao = avaliarRetornoCompradora({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          perfilUso: cacamba.perfilUso,
          statusCarga: cacamba.statusCarga,
          proprietarioId: cacamba.proprietarioId,
        },
        substituida: fixa
          ? { fixa, escolhidaPeloSistema, dataUltimaMovimentacao: await this.buscarUltimaMovimentacao(tx, fixa.id) }
          : null,
        local: { informado, vaziasAtivos },
        agora,
        dataHora,
        dataUltimaMovimentacao: await this.buscarUltimaMovimentacao(tx, cacamba.id),
      });
      if (avaliacao.violacao) throw excecaoDaViolacao(avaliacao.violacao);
      const r = avaliacao.resultado;
      const grupoTrocaId = r.troca ? randomUUID() : null;
      const materialId = r.troca ? r.materialId : null; // de volta às vazias, a caçamba segue sem material

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tenantId: cacamba.tenantId,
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
          estadoAnteriorCacamba: this.snapshotCacamba(cacamba),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, cacamba.id, dataHora, {
        localId: r.localDestinoId,
        statusCarga: r.troca ? 'EM_ENCHIMENTO' : 'VAZIA',
        materialAtualId: materialId,
      });

      if (!r.troca) return { movimentacaoId: criada.id, cacambaId: cacamba.id, avisos: r.avisos };

      const [daTroca] = await tx
        .insert(movimentacoes)
        .values({
          tenantId: cacamba.tenantId,
          tipoOperacao: 'TROCA_FIXA',
          dataHora,
          cacambaId: r.substituidaId,
          localOrigemId: r.localDestinoId,
          localDestinoId: r.localDestinoId,
          materialId: r.materialId,
          usuarioId,
          taraKg: fixa!.taraPadraoKg,
          grupoTrocaId,
          estadoAnteriorCacamba: {
            localId: r.localDestinoId,
            subcontratadaId: null,
            statusCarga: fixa!.statusCarga,
            materialAtualId: r.materialId,
            bloqueada: false,
          },
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, r.substituidaId, dataHora, { statusCarga: 'CHEIA_P_VENDA' });

      return {
        movimentacaoId: criada.id,
        cacambaId: cacamba.id,
        par: { movimentacaoId: daTroca.id, cacambaId: r.substituidaId },
        avisos: r.avisos,
      };
    });

    return { ...resultado, substituida: par };
  }

  async registrarMovimentacaoInterna(
    dto: MovimentacaoInternaDto,
    usuarioId: number,
    agora = new Date(),
    chave?: string,
  ) {
    const dataHora = this.resolverDataHora(dto.dataHora, agora);

    const { movimentacao, cacamba } = await this.lancar('INTERNA', { dto, usuarioId, chave }, async (tx) => {
      const cacamba = await this.buscarCacambaComTrava(tx, dto.cacambaId);
      const localDestino = (await this.buscarLocalInformado(tx, dto.localDestinoId))!;
      const subcontratadaAtual = await this.buscarSubcontratadaAtual(tx, cacamba.subcontratadaId);
      const material = dto.materialId !== undefined ? await this.buscarMaterial(tx, dto.materialId) : null;
      if (dto.materialId !== undefined && !material) {
        throw referenciaInvalida('MATERIAL_NAO_ENCONTRADO', `Material ${dto.materialId} não encontrado.`);
      }
      const ultima = await this.buscarUltimaMovimentacao(tx, cacamba.id);

      const violacao = validarMovimentacaoInterna({
        cacamba: {
          numero: cacamba.numero,
          tipoRecipiente: cacamba.tipoRecipiente,
          proprietarioId: cacamba.proprietarioId,
          statusCarga: cacamba.statusCarga,
          localAtualId: cacamba.localId,
          subcontratadaAtual,
        },
        localDestino: {
          id: localDestino.id,
          nome: localDestino.nome,
          funcao: localDestino.funcao,
          ativo: localDestino.ativo,
        },
        material,
        agora,
        dataHora,
        dataUltimaMovimentacao: ultima,
      });
      if (violacao) throw excecaoDaViolacao(violacao);

      const iniciandoEnchimentoInterno = cacamba.statusCarga === 'VAZIA' && localDestino.funcao === 'FIXAS';

      const [criada] = await tx
        .insert(movimentacoes)
        .values({
          tenantId: cacamba.tenantId,
          tipoOperacao: 'MOVIMENTACAO_INTERNA',
          dataHora,
          cacambaId: cacamba.id,
          localOrigemId: cacamba.localId,
          localDestinoId: localDestino.id,
          materialId: iniciandoEnchimentoInterno ? material!.id : cacamba.materialAtualId,
          usuarioId,
          motorista: dto.motorista ?? null,
          taraKg: cacamba.taraPadraoKg,
          estadoAnteriorCacamba: this.snapshotCacamba(cacamba),
          observacao: dto.observacao ?? null,
        })
        .returning({ id: movimentacoes.id });

      await this.atualizarCacamba(tx, cacamba.id, dataHora, {
        localId: localDestino.id,
        ...(iniciandoEnchimentoInterno ? { statusCarga: 'EM_ENCHIMENTO', materialAtualId: material!.id } : {}),
      });

      return { movimentacaoId: criada.id, cacambaId: cacamba.id };
    });
    return { movimentacao, cacamba };
  }

  preencherNfVenda(movimentacaoId: string, dto: PreencherNfVendaDto, usuarioId: number, agora = new Date()) {
    return this.gravarNfVenda(movimentacaoId, dto.numeroNf, null, usuarioId, agora);
  }

  corrigirNfVenda(movimentacaoId: string, dto: CorrigirNfVendaDto, usuarioId: number, agora = new Date()) {
    return this.gravarNfVenda(movimentacaoId, dto.numeroNf, dto.justificativa, usuarioId, agora);
  }

  /** Com justificativa, corrige a NF já informada; sem ela, só preenche a que está pendente. */
  private async gravarNfVenda(
    movimentacaoId: string,
    numeroNf: string,
    justificativa: string | null,
    usuarioId: number,
    agora: Date,
  ) {
    const corrigindo = justificativa !== null;
    const movimentacao = await this.tenantDb.emTransacao(async (tx) => {
      const [mov] = await tx.select().from(movimentacoes).where(eq(movimentacoes.id, movimentacaoId)).for('update');
      if (!mov) {
        throw naoEncontrado('MOVIMENTACAO_NAO_ENCONTRADA', `Movimentação ${movimentacaoId} não encontrada.`);
      }
      if (mov.tipoOperacao !== 'VENDA_COLETA') {
        throw excecaoDaViolacao(
          estado('MOVIMENTACAO_NAO_E_VENDA', 'Apenas movimentações de venda/coleta podem receber NF da venda.'),
        );
      }
      if (await this.foiEstornada(tx, mov.id)) {
        throw excecaoDaViolacao(
          estado('MOVIMENTACAO_JA_ESTORNADA', `A movimentação ${movimentacaoId} foi estornada e não recebe NF.`),
        );
      }
      if (!corrigindo && mov.numeroNf !== null) {
        throw excecaoDaViolacao(
          estado('NF_VENDA_JA_PREENCHIDA', `A movimentação ${movimentacaoId} já possui NF da venda preenchida.`),
        );
      }
      if (corrigindo && mov.numeroNf === null) {
        throw excecaoDaViolacao(
          estado('NF_VENDA_PENDENTE', 'Esta venda ainda não tem NF: preencha o número em vez de corrigir.'),
        );
      }
      if (mov.numeroNf === numeroNf) {
        throw excecaoDaViolacao(regra('CORRECAO_SEM_ALTERACAO', `A NF desta venda já é ${numeroNf}.`));
      }

      await tx
        .update(movimentacoes)
        .set({
          numeroNf,
          nfPreenchidaPorId: usuarioId,
          nfPreenchidaEm: agora,
        })
        .where(eq(movimentacoes.id, mov.id));

      await this.auditoria.registrar(
        {
          tenantId: mov.tenantId,
          autorUsuarioId: usuarioId,
          autorTipo: 'USUARIO',
          acao: corrigindo ? 'NF_VENDA_CORRIGIDA' : 'NF_VENDA_PREENCHIDA',
          alvoTipo: 'movimentacoes',
          alvoId: mov.id,
          estadoAnterior: { numeroNf: mov.numeroNf },
          estadoNovo: { numeroNf },
          motivo: justificativa,
        },
        tx,
      );
      const [atualizada] = await this.consulta(tx).where(eq(movimentacoes.id, mov.id));
      return atualizada;
    });

    this.sheetsMirror?.espelharAsync(movimentacao);
    return { movimentacao };
  }

  async estornarMovimentacao(
    movimentacaoId: string,
    dto: EstornoDto,
    usuarioId: number,
    agora = new Date(),
    chave?: string,
  ) {
    const pedido = { dto: { movimentacaoId, ...dto }, usuarioId, chave };
    const { movimentacao, cacamba, par } = await this.lancar('ESTORNO', pedido, async (tx) => {
      const [previa] = await tx.select().from(movimentacoes).where(eq(movimentacoes.id, movimentacaoId));
      if (!previa) {
        throw naoEncontrado('MOVIMENTACAO_NAO_ENCONTRADA', `Movimentação ${movimentacaoId} não encontrada.`);
      }
      if (previa.tipoOperacao === 'ESTORNO') {
        throw excecaoDaViolacao(estado('MOVIMENTACAO_E_ESTORNO', 'Não é possível estornar um registro de estorno.'));
      }

      const candidatas = previa.grupoTrocaId
        ? await tx
            .select()
            .from(movimentacoes)
            .where(and(eq(movimentacoes.grupoTrocaId, previa.grupoTrocaId), ne(movimentacoes.tipoOperacao, 'ESTORNO')))
        : [previa];

      // trava todas as caçambas envolvidas em ordem determinística de ID para evitar deadlock em trocas pareadas
      const cacambaIds = [...new Set(candidatas.map((m) => m.cacambaId))].sort((a, b) => a - b);
      await tx
        .select({ id: cacambas.id })
        .from(cacambas)
        .where(inArray(cacambas.id, cacambaIds))
        .orderBy(asc(cacambas.id))
        .for('update');

      const alvoIds = candidatas.map((m) => m.id).sort();
      const alvos = await tx
        .select()
        .from(movimentacoes)
        .where(inArray(movimentacoes.id, alvoIds))
        .orderBy(asc(movimentacoes.id))
        .for('update');

      for (const alvo of alvos) {
        if (await this.foiEstornada(tx, alvo.id)) {
          throw excecaoDaViolacao(
            estado('MOVIMENTACAO_JA_ESTORNADA', `A movimentação ${alvo.id} já foi estornada anteriormente.`),
          );
        }
        if (!alvo.estadoAnteriorCacamba) {
          throw excecaoDaViolacao(
            estado(
              'ESTORNO_INDISPONIVEL',
              `A movimentação ${alvo.id} não possui registro do estado anterior para estorno seguro.`,
            ),
          );
        }

        const [ultimaValida] = await tx
          .select({ id: movimentacoes.id })
          .from(movimentacoes)
          .where(and(eq(movimentacoes.cacambaId, alvo.cacambaId), this.valida(tx)))
          .orderBy(desc(movimentacoes.dataHora), desc(movimentacoes.criadoEm), desc(movimentacoes.id))
          .limit(1);

        if (!ultimaValida || ultimaValida.id !== alvo.id) {
          throw excecaoDaViolacao(
            estado(
              'APENAS_ULTIMA_MOVIMENTACAO_PODE_SER_ESTORNADA',
              'Apenas a última movimentação não estornada de cada caçamba envolvida pode ser estornada.',
            ),
          );
        }
      }

      const grupoEstornoId = alvos.length > 1 ? randomUUID() : null;
      const criados = new Map<string, { movimentacaoId: string; cacambaId: number }>();

      for (const alvo of alvos) {
        const cacamba = await this.buscarCacamba(tx, alvo.cacambaId);
        const anterior = alvo.estadoAnteriorCacamba!;
        await this.validarEstadoAnteriorNoTenant(tx, alvo.tenantId, anterior);

        const [estorno] = await tx
          .insert(movimentacoes)
          .values({
            tenantId: alvo.tenantId,
            tipoOperacao: 'ESTORNO',
            dataHora: agora,
            cacambaId: alvo.cacambaId,
            localOrigemId: cacamba.localId,
            localDestinoId: anterior.localId,
            subcontratadaId: anterior.subcontratadaId,
            materialId: anterior.materialAtualId,
            usuarioId,
            taraKg: alvo.taraKg,
            justificativa: dto.justificativa,
            grupoTrocaId: grupoEstornoId,
            estornaMovimentacaoId: alvo.id,
            observacao: dto.observacao ?? null,
          })
          .returning({ id: movimentacoes.id });

        await this.atualizarCacamba(tx, alvo.cacambaId, agora, {
          localId: anterior.localId,
          subcontratadaId: anterior.subcontratadaId,
          statusCarga: anterior.statusCarga,
          materialAtualId: anterior.materialAtualId,
          bloqueada: anterior.bloqueada,
        });

        await tx
          .update(programacoesColeta)
          .set({ status: 'AGENDADA', concluidaPorMovimentacaoId: null, atualizadoEm: agora })
          .where(eq(programacoesColeta.concluidaPorMovimentacaoId, alvo.id));
        if (anterior.statusCarga !== 'CHEIA_P_VENDA' || anterior.bloqueada) {
          await tx
            .update(programacoesColeta)
            .set({ status: 'CANCELADA', atualizadoEm: agora })
            .where(and(eq(programacoesColeta.cacambaId, alvo.cacambaId), eq(programacoesColeta.status, 'AGENDADA')));
        }

        criados.set(alvo.id, { movimentacaoId: estorno.id, cacambaId: alvo.cacambaId });
      }

      const outro = [...criados.entries()].find(([id]) => id !== movimentacaoId)?.[1] ?? null;
      return { ...criados.get(movimentacaoId)!, par: outro };
    });

    return { movimentacao, cacamba, parEstornado: par };
  }

  async listarFixasSubstituiveis(cacambaId: number) {
    const ids = await this.tenantDb.emTransacao(async (tx) => {
      const cacamba = await this.buscarCacamba(tx, cacambaId);
      const violacao = avaliarCacambaQueChega(cacamba);
      if (violacao) throw excecaoDaViolacao(violacao);
      return (await this.carregarFixas(tx, this.emBaia()))
        .filter((fixa) => avaliarSubstituicao(cacamba, fixa) === null)
        .map((fixa) => fixa.id);
    });
    return this.cacambasService.listarPorIds(ids);
  }

  /** Nula quando a empresa desligou a comparação de peso. */
  private async lerTolerancia(tx: Transacao) {
    const [cfg] = await tx
      .select({
        toleranciaPesoPercent: configuracoesEmpresa.toleranciaPesoPercent,
        comparacaoPesoAtiva: configuracoesEmpresa.comparacaoPesoAtiva,
      })
      .from(configuracoesEmpresa)
      .limit(1);
    if (cfg && !cfg.comparacaoPesoAtiva) return null;
    return Number(cfg?.toleranciaPesoPercent ?? this.config.getOrThrow('TOLERANCIA_PESO_PERCENT'));
  }

  private resolverDataHora(dataHora: string | undefined, agora: Date) {
    return dataHora ? new Date(dataHora) : agora;
  }

  private resolverTara(taraInformada: number | null | undefined, taraPadraoKg: string) {
    return taraInformada == null ? taraPadraoKg : taraInformada.toFixed(2);
  }

  private async buscarCacamba(tx: Transacao, id: number) {
    const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, id));
    if (!cacamba) {
      throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${id} não encontrada.`);
    }
    return cacamba;
  }

  private async buscarCacambaComTrava(tx: Transacao, id: number) {
    const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, id)).for('update');
    if (!cacamba) {
      throw naoEncontrado('CACAMBA_NAO_ENCONTRADA', `Caçamba ${id} não encontrada.`);
    }
    return cacamba;
  }

  private async buscarUltimaMovimentacao(tx: Transacao, cacambaId: number) {
    const [{ ultima }] = await tx
      .select({ ultima: max(movimentacoes.dataHora) })
      .from(movimentacoes)
      .where(and(eq(movimentacoes.cacambaId, cacambaId), this.valida(tx)));
    return ultima;
  }

  /** Nem estorno nem estornada: o que foi desfeito não limita a data do relançamento. */
  private valida(tx: Transacao) {
    return and(
      ne(movimentacoes.tipoOperacao, 'ESTORNO'),
      notExists(
        tx
          .select({ id: estornoRelacionado.id })
          .from(estornoRelacionado)
          .where(eq(estornoRelacionado.estornaMovimentacaoId, movimentacoes.id)),
      ),
    );
  }

  private async foiEstornada(tx: Transacao, movimentacaoId: string) {
    const [estorno] = await tx
      .select({ id: movimentacoes.id })
      .from(movimentacoes)
      .where(eq(movimentacoes.estornaMovimentacaoId, movimentacaoId))
      .limit(1);
    return estorno !== undefined;
  }

  private async buscarSubcontratadaAtual(tx: Transacao, subcontratadaId: number | null) {
    if (subcontratadaId === null) return null;
    const [subcontratada] = await tx
      .select({ nome: subcontratadas.nome })
      .from(subcontratadas)
      .where(eq(subcontratadas.id, subcontratadaId));
    return subcontratada ?? null;
  }

  private async buscarMaterialAtual(tx: Transacao, materialId: number | null) {
    if (materialId === null) return null;
    const [material] = await tx
      .select({ id: materiais.id, nome: materiais.nome })
      .from(materiais)
      .where(eq(materiais.id, materialId));
    return material ?? null;
  }

  private async buscarLocalInformado(tx: Transacao, localDestinoId: number | null | undefined) {
    if (localDestinoId == null) return null;
    // a trava faz a desativação do local esperar o lançamento, e o lançamento enxergar a desativação
    const [local] = await tx.select().from(locais).where(eq(locais.id, localDestinoId)).for('share');
    if (!local) {
      throw referenciaInvalida('LOCAL_NAO_ENCONTRADO', `Local ${localDestinoId} não encontrado.`);
    }
    return local;
  }

  private listarLocaisAtivosPorFuncao(tx: Transacao, funcao: typeof locais.$inferSelect.funcao) {
    return tx
      .select()
      .from(locais)
      .where(and(eq(locais.funcao, funcao), eq(locais.ativo, true)))
      .for('share');
  }

  private async atualizarCacamba(
    tx: Transacao,
    id: number,
    dataHora: Date,
    campos: Omit<Partial<typeof cacambas.$inferInsert>, 'id' | 'dataAtualizacao' | 'versaoBackend'>,
  ) {
    await tx
      .update(cacambas)
      .set({
        ...campos,
        dataAtualizacao: dataHora,
        versaoBackend: sql`${cacambas.versaoBackend} + 1`,
      })
      .where(eq(cacambas.id, id));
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

  private async validarEstadoAnteriorNoTenant(tx: Transacao, tenantId: string, anterior: EstadoAnteriorCacamba) {
    if (anterior.localId !== null) {
      const [local] = await tx
        .select({ nome: locais.nome, ativo: locais.ativo, funcao: locais.funcao })
        .from(locais)
        .where(and(eq(locais.tenantId, tenantId), eq(locais.id, anterior.localId)))
        .limit(1)
        .for('share');
      if (!local) {
        throw referenciaInvalida('ESTADO_ANTERIOR_INVALIDO', 'Local do estado anterior não pertence à empresa.');
      }
      if (!local.ativo || !STATUS_POR_FUNCAO[local.funcao].includes(anterior.statusCarga)) {
        throw excecaoDaViolacao(
          estado(
            'ESTORNO_DESTINO_INDISPONIVEL',
            `O estorno devolveria a caçamba ao local ${local.nome}, que ${local.ativo ? 'mudou de função' : 'está inativo'}. Reative ou ajuste o local antes.`,
          ),
        );
      }
    }
    if (anterior.subcontratadaId !== null) {
      const [sub] = await tx
        .select({ nome: subcontratadas.nome, ativo: subcontratadas.ativo })
        .from(subcontratadas)
        .where(and(eq(subcontratadas.tenantId, tenantId), eq(subcontratadas.id, anterior.subcontratadaId)))
        .limit(1)
        .for('share');
      if (!sub) {
        throw referenciaInvalida(
          'ESTADO_ANTERIOR_INVALIDO',
          'Subcontratada do estado anterior não pertence à empresa.',
        );
      }
      if (!sub.ativo) {
        throw excecaoDaViolacao(
          estado(
            'ESTORNO_DESTINO_INDISPONIVEL',
            `O estorno devolveria a caçamba à unidade ${sub.nome}, que está inativa. Reative a unidade antes.`,
          ),
        );
      }
    }
    if (anterior.materialAtualId !== null) {
      const [mat] = await tx
        .select({ id: materiais.id })
        .from(materiais)
        .where(and(eq(materiais.tenantId, tenantId), eq(materiais.id, anterior.materialAtualId)))
        .limit(1);
      if (!mat) {
        throw referenciaInvalida('ESTADO_ANTERIOR_INVALIDO', 'Material do estado anterior não pertence à empresa.');
      }
    }
  }

  private snapshotCacamba(cacamba: typeof cacambas.$inferSelect): EstadoAnteriorCacamba {
    return {
      localId: cacamba.localId,
      subcontratadaId: cacamba.subcontratadaId,
      statusCarga: cacamba.statusCarga,
      materialAtualId: cacamba.materialAtualId,
      bloqueada: cacamba.bloqueada,
    };
  }

  private async buscarOrigemDaNf(tx: Transacao, cacambaId: number) {
    const ultimaDoTipo = async (tipos: (typeof movimentacoes.$inferSelect.tipoOperacao)[]) => {
      const [achada] = await tx
        .select()
        .from(movimentacoes)
        .where(
          and(
            eq(movimentacoes.cacambaId, cacambaId),
            inArray(movimentacoes.tipoOperacao, tipos),
            notExists(
              tx
                .select({ id: estornoRelacionado.id })
                .from(estornoRelacionado)
                .where(eq(estornoRelacionado.estornaMovimentacaoId, movimentacoes.id)),
            ),
          ),
        )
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
