import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { cacambas, locais, materiais, statusCargaEnum, subcontratadas, transportadoras } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';

const ordemNatural = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

@Injectable()
export class DashboardService {
  constructor(private readonly tenantDb: TenantDbService) {}

  async resumo(proprietarioId?: number) {
    // o filtro por proprietário entra no JOIN (e não no WHERE) para locais e subcontratadas
    // vazios continuarem aparecendo com quantidade 0
    const doProprietario = proprietarioId ? eq(cacambas.proprietarioId, proprietarioId) : undefined;

    const [status, [{ bloqueadas }], locaisQtd, subsQtd, cheias, donos] = await this.tenantDb.emTransacao((tx) =>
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
      ]),
    );

    // todos os status aparecem, mesmo os que não têm nenhuma caçamba
    const porStatus = Object.fromEntries(statusCargaEnum.enumValues.map((s) => [s, 0])) as Record<
      (typeof statusCargaEnum.enumValues)[number],
      number
    >;
    status.forEach((s) => {
      porStatus[s.status] = s.quantidade;
    });

    return {
      total: status.reduce((soma, s) => soma + s.quantidade, 0),
      bloqueadas,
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
}
