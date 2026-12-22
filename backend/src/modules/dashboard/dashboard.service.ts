import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { and, asc, count, desc, eq, isNotNull, isNull, lte, notExists } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  cacambas,
  compradoras,
  configuracoesEmpresa,
  locais,
  materiais,
  movimentacoes,
  programacoesColeta,
  statusCargaEnum,
  subcontratadas,
  transportadoras,
} from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';

const ordemNatural = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

@Injectable()
export class DashboardService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly motoristaMascara: MotoristaMascaraService,
  ) {}

  async resumo(proprietarioId?: number) {
    // o filtro por proprietário entra no JOIN (e não no WHERE) para locais e subcontratadas
    // vazios continuarem aparecendo com quantidade 0
    const doProprietario = proprietarioId ? eq(cacambas.proprietarioId, proprietarioId) : undefined;

    const [status, [{ bloqueadas }], [{ emExternas }], [{ emFixas }], locaisQtd, subsQtd, cheias, donos, [cfg]] =
      await this.tenantDb.emTransacao((tx) =>
        Promise.all([
          tx
            .select({ status: cacambas.statusCarga, quantidade: count() })
            .from(cacambas)
            .where(doProprietario)
            .groupBy(cacambas.statusCarga),

          tx
            .select({ bloqueadas: count() })
            .from(cacambas)
            .where(and(eq(cacambas.bloqueada, true), doProprietario)),

          tx
            .select({ emExternas: count() })
            .from(cacambas)
            .where(and(eq(cacambas.statusCarga, 'EM_ENCHIMENTO'), isNotNull(cacambas.subcontratadaId), doProprietario)),

          tx
            .select({ emFixas: count() })
            .from(cacambas)
            .where(and(eq(cacambas.statusCarga, 'EM_ENCHIMENTO'), isNotNull(cacambas.localId), doProprietario)),

          tx
            .select({ id: locais.id, nome: locais.nome, funcao: locais.funcao, quantidade: count(cacambas.id) })
            .from(locais)
            .leftJoin(cacambas, and(eq(cacambas.localId, locais.id), doProprietario))
            .groupBy(locais.id)
            .orderBy(asc(locais.funcao), asc(locais.nome)),

          tx
            .select({ id: subcontratadas.id, nome: subcontratadas.nome, quantidade: count(cacambas.id) })
            .from(subcontratadas)
            .leftJoin(cacambas, and(eq(cacambas.subcontratadaId, subcontratadas.id), doProprietario))
            .groupBy(subcontratadas.id)
            .orderBy(desc(count(cacambas.id)), asc(subcontratadas.nome)),

          tx
            .select({ materialId: materiais.id, material: materiais.nome, quantidade: count(cacambas.id) })
            .from(cacambas)
            .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
            .where(and(eq(cacambas.statusCarga, 'CHEIA_P_VENDA'), doProprietario))
            .groupBy(materiais.id)
            .orderBy(desc(count(cacambas.id)), asc(materiais.nome)),

          tx
            .select({ id: transportadoras.id, nome: transportadoras.nome, quantidade: count(cacambas.id) })
            .from(transportadoras)
            .leftJoin(cacambas, eq(cacambas.proprietarioId, transportadoras.id))
            .where(proprietarioId ? eq(transportadoras.id, proprietarioId) : undefined)
            .groupBy(transportadoras.id)
            .orderBy(asc(transportadoras.nome)),

          tx
            .select({
              comparacaoPesoAtiva: configuracoesEmpresa.comparacaoPesoAtiva,
              painelPatioInternoAtivo: configuracoesEmpresa.painelPatioInternoAtivo,
            })
            .from(configuracoesEmpresa)
            .limit(1),
        ]),
      );

    const comparacaoPesoAtiva = cfg?.comparacaoPesoAtiva ?? true;
    const painelPatioInternoAtivo = cfg?.painelPatioInternoAtivo ?? false;

    const porStatus = Object.fromEntries(statusCargaEnum.enumValues.map((s) => [s, 0])) as Record<
      (typeof statusCargaEnum.enumValues)[number],
      number
    >;
    status.forEach((s) => {
      porStatus[s.status] = s.quantidade;
    });

    return {
      total: status.reduce((soma, s) => soma + s.quantidade, 0),
      bloqueadas: comparacaoPesoAtiva ? bloqueadas : 0,
      comparacaoPesoAtiva,
      painelPatioInternoAtivo,
      emUnidadesExternas: emExternas,
      emPatioInternoFixas: emFixas,
      porStatus,
      porLocal: locaisQtd,
      subcontratadas: {
        total: subsQtd.reduce((soma, s) => soma + s.quantidade, 0),
        itens: subsQtd,
      },
      cheiasParaVendaPorMaterial: cheias.map((c) => ({
        materialId: c.materialId,
        material: c.material ?? 'Sem material informado',
        quantidade: c.quantidade,
      })),
      porProprietario: donos,
    };
  }

  async estoqueSubcontratadas(proprietarioId?: number) {
    const linhas = await this.tenantDb.emTransacao((tx) =>
      tx
        .select({
          subId: subcontratadas.id,
          subNome: subcontratadas.nome,
          materialId: materiais.id,
          material: materiais.nome,
          numero: cacambas.numero,
        })
        .from(cacambas)
        .innerJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
        .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
        .where(proprietarioId ? eq(cacambas.proprietarioId, proprietarioId) : undefined),
    );

    type Grupo = { materialId: number | null; material: string | null; cacambas: string[] };
    const subs = new Map<number, { id: number; nome: string; porMaterial: Map<number | null, Grupo> }>();

    for (const l of linhas) {
      const sub = subs.get(l.subId) ?? { id: l.subId, nome: l.subNome, porMaterial: new Map<number | null, Grupo>() };
      subs.set(l.subId, sub);
      const grupo = sub.porMaterial.get(l.materialId) ?? {
        materialId: l.materialId,
        material: l.material,
        cacambas: [],
      };
      sub.porMaterial.set(l.materialId, grupo);
      grupo.cacambas.push(l.numero);
    }

    const itens = [...subs.values()]
      .map((sub) => {
        const materiaisDaSub = [...sub.porMaterial.values()]
          .map((g) => ({
            materialId: g.materialId,
            material: g.material,
            quantidade: g.cacambas.length,
            cacambas: g.cacambas.sort(ordemNatural.compare),
          }))
          .sort(
            (a, b) =>
              Number(a.materialId === null) - Number(b.materialId === null) ||
              b.quantidade - a.quantidade ||
              (a.material ?? '').localeCompare(b.material ?? '', 'pt-BR'),
          );
        return {
          id: sub.id,
          nome: sub.nome,
          total: materiaisDaSub.reduce((soma, m) => soma + m.quantidade, 0),
          materiais: materiaisDaSub,
        };
      })
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));

    return { total: linhas.length, subcontratadas: itens };
  }

  /** Dashboard 3 e consulta do chat: caçambas paradas há mais de N dias (com teto configurável por empresa). */
  async cacambasParadas(diasSolicitados?: number) {
    return this.tenantDb.emTransacao(async (tx) => {
      const [cfg] = await tx
        .select({
          diasCacambaParada: configuracoesEmpresa.diasCacambaParada,
          tetoDiasParada: configuracoesEmpresa.tetoDiasParada,
        })
        .from(configuracoesEmpresa)
        .limit(1);

      const tetoDiasParada = cfg?.tetoDiasParada ?? 90;
      const dias = diasSolicitados ?? cfg?.diasCacambaParada ?? 15;

      if (!Number.isInteger(dias) || dias < 1 || dias > tetoDiasParada) {
        throw new UnprocessableEntityException({
          message: `O parâmetro de dias deve ficar entre 1 e o teto da empresa (${tetoDiasParada}).`,
          codigo: 'DIAS_PARADA_ACIMA_TETO',
        });
      }

      const corte = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
      const itens = await tx
        .select({
          numero: cacambas.numero,
          statusCarga: cacambas.statusCarga,
          local: locais.nome,
          unidadeExterna: subcontratadas.nome,
          material: materiais.nome,
          ultimaAtualizacao: cacambas.dataAtualizacao,
        })
        .from(cacambas)
        .leftJoin(locais, eq(cacambas.localId, locais.id))
        .leftJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
        .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
        .where(lte(cacambas.dataAtualizacao, corte))
        .orderBy(asc(cacambas.dataAtualizacao))
        .limit(100);

      return { dias, tetoDiasParada, total: itens.length, itens };
    });
  }

  /** Métrica compartilhada: coletas programadas em aberto. */
  async coletasProgramadas(usuario: Pick<UsuarioAutenticado, 'perfil' | 'tenantId'>) {
    const brutos = await this.tenantDb.emTransacao((tx) =>
      tx
        .select({
          id: programacoesColeta.id,
          dataPrevista: programacoesColeta.dataPrevista,
          cacamba: cacambas.numero,
          compradora: compradoras.nome,
          observacao: programacoesColeta.observacao,
        })
        .from(programacoesColeta)
        .innerJoin(cacambas, eq(programacoesColeta.cacambaId, cacambas.id))
        .innerJoin(compradoras, eq(programacoesColeta.compradoraId, compradoras.id))
        .where(eq(programacoesColeta.status, 'AGENDADA'))
        .orderBy(asc(programacoesColeta.dataPrevista), asc(cacambas.numero))
        .limit(100),
    );
    const itens = await this.motoristaMascara.aplicarEmRegistros(usuario, brutos);
    return { total: itens.length, itens };
  }

  /** Métrica compartilhada: vendas/coletas sem NF preenchida (não estornadas), com motorista mascarado para AUDITOR. */
  async coletadasSemNfVenda(usuario: Pick<UsuarioAutenticado, 'perfil' | 'tenantId'>) {
    const estornos = alias(movimentacoes, 'estornos_nf');
    const brutos = await this.tenantDb.emTransacao((tx) =>
      tx
        .select({
          id: movimentacoes.id,
          dataHora: movimentacoes.dataHora,
          cacamba: cacambas.numero,
          material: materiais.nome,
          pesoLiquidoKg: movimentacoes.pesoLiquidoKg,
          motorista: movimentacoes.motorista,
          justificativa: movimentacoes.justificativa,
          observacao: movimentacoes.observacao,
        })
        .from(movimentacoes)
        .innerJoin(cacambas, eq(movimentacoes.cacambaId, cacambas.id))
        .leftJoin(materiais, eq(movimentacoes.materialId, materiais.id))
        .where(
          and(
            eq(movimentacoes.tipoOperacao, 'VENDA_COLETA'),
            isNull(movimentacoes.numeroNf),
            notExists(
              tx.select({ id: estornos.id }).from(estornos).where(eq(estornos.estornaMovimentacaoId, movimentacoes.id)),
            ),
          ),
        )
        .orderBy(desc(movimentacoes.dataHora))
        .limit(100),
    );

    const itens = await this.motoristaMascara.aplicarEmRegistros(usuario, brutos);
    return { total: itens.length, itens };
  }

  /** Dashboard 4: pendências operacionais consolidadas (programações, vendas sem NF e bloqueios quando comparação ativa). */
  async pendenciasOperacionais(usuario: Pick<UsuarioAutenticado, 'perfil' | 'tenantId'>) {
    const [programadas, semNf, cfgRes] = await Promise.all([
      this.coletasProgramadas(usuario),
      this.coletadasSemNfVenda(usuario),
      this.tenantDb.emTransacao((tx) =>
        tx
          .select({ comparacaoPesoAtiva: configuracoesEmpresa.comparacaoPesoAtiva })
          .from(configuracoesEmpresa)
          .limit(1),
      ),
    ]);

    const comparacaoPesoAtiva = cfgRes[0]?.comparacaoPesoAtiva ?? true;
    const bloqueadas = comparacaoPesoAtiva
      ? await this.tenantDb.emTransacao((tx) =>
          tx
            .select({
              numero: cacambas.numero,
              local: locais.nome,
              material: materiais.nome,
              dataAtualizacao: cacambas.dataAtualizacao,
            })
            .from(cacambas)
            .leftJoin(locais, eq(cacambas.localId, locais.id))
            .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
            .where(eq(cacambas.bloqueada, true))
            .orderBy(asc(cacambas.dataAtualizacao))
            .limit(50),
        )
      : [];

    return {
      coletasProgramadas: programadas,
      coletadasSemNfVenda: semNf,
      divergenciasNf: {
        oculto: !comparacaoPesoAtiva,
        total: bloqueadas.length,
        itens: bloqueadas,
      },
    };
  }
}
