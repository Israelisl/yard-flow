import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, ilike, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { cacambas, locais, materiais, subcontratadas, transportadoras } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { ListarCacambasQuery } from './dto/listar-cacambas.query';

// o mesmo material aparece duas vezes (atual e padrão), então cada junção precisa de um apelido
const materialAtual = alias(materiais, 'material_atual');
const materialPadrao = alias(materiais, 'material_padrao');

// % e _ são curingas do ILIKE; o usuário digita como texto comum
const escaparCuringas = (texto: string) => texto.replace(/[\\%_]/g, '\\$&');

const ORDEM_NATURAL = [
  sql`regexp_replace(${cacambas.numero}, '[0-9].*$', '')`,
  sql`nullif(regexp_replace(${cacambas.numero}, '[^0-9]', '', 'g'), '')::int`,
  asc(cacambas.numero),
];

@Injectable()
export class CacambasService {
  constructor(private readonly tenantDb: TenantDbService) {}

  private consulta(tx: Transacao) {
    return tx
      .select({
        id: cacambas.id,
        numero: cacambas.numero,
        tipoRecipiente: cacambas.tipoRecipiente,
        perfilUso: cacambas.perfilUso,
        taraPadraoKg: cacambas.taraPadraoKg,
        statusCarga: cacambas.statusCarga,
        bloqueada: cacambas.bloqueada,
        proprietario: { id: transportadoras.id, nome: transportadoras.nome },
        local: { id: locais.id, nome: locais.nome },
        subcontratada: { id: subcontratadas.id, nome: subcontratadas.nome },
        materialAtual: { id: materialAtual.id, nome: materialAtual.nome },
        materialPadrao: { id: materialPadrao.id, nome: materialPadrao.nome },
        dataAtualizacao: cacambas.dataAtualizacao,
      })
      .from(cacambas)
      .innerJoin(transportadoras, eq(cacambas.proprietarioId, transportadoras.id))
      .leftJoin(locais, eq(cacambas.localId, locais.id))
      .leftJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
      .leftJoin(materialAtual, eq(cacambas.materialAtualId, materialAtual.id))
      .leftJoin(materialPadrao, eq(cacambas.materialPadraoId, materialPadrao.id));
  }

  listar(f: ListarCacambasQuery) {
    const busca = f.busca?.trim();
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(
          and(
            f.statusCarga ? eq(cacambas.statusCarga, f.statusCarga) : undefined,
            f.perfilUso ? eq(cacambas.perfilUso, f.perfilUso) : undefined,
            f.tipoRecipiente ? eq(cacambas.tipoRecipiente, f.tipoRecipiente) : undefined,
            f.proprietarioId ? eq(cacambas.proprietarioId, f.proprietarioId) : undefined,
            f.localId ? eq(cacambas.localId, f.localId) : undefined,
            f.subcontratadaId ? eq(cacambas.subcontratadaId, f.subcontratadaId) : undefined,
            f.materialId ? eq(cacambas.materialAtualId, f.materialId) : undefined,
            f.semMaterial === undefined
              ? undefined
              : f.semMaterial
                ? isNull(cacambas.materialAtualId)
                : isNotNull(cacambas.materialAtualId),
            busca ? ilike(cacambas.numero, `%${escaparCuringas(busca)}%`) : undefined,
          ),
        )
        .orderBy(...ORDEM_NATURAL)
        .limit(1000),
    );
  }

  async listarPorIds(ids: number[]) {
    if (ids.length === 0) return [];
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(inArray(cacambas.id, ids))
        .orderBy(...ORDEM_NATURAL)
        .limit(1000),
    );
  }

  async buscarPorId(id: number) {
    const [linha] = await this.tenantDb.emTransacao((tx) => this.consulta(tx).where(eq(cacambas.id, id)));

    if (!linha) {
      throw new NotFoundException(`Caçamba ${id} não encontrada`);
    }
    return linha;
  }
}
