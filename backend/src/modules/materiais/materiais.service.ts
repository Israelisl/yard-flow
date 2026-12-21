import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { compradoras, materiais } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';

@Injectable()
export class MateriaisService {
  constructor(private readonly tenantDb: TenantDbService) {}

  private consulta(tx: Transacao) {
    return tx
      .select({
        id: materiais.id,
        nome: materiais.nome,
        ativo: materiais.ativo,
        compradoraId: materiais.compradoraId,
        compradora: compradoras.nome,
      })
      .from(materiais)
      .innerJoin(compradoras, eq(materiais.compradoraId, compradoras.id));
  }

  listar(filtros: { ativo?: boolean; compradoraId?: number }) {
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(
          and(
            filtros.ativo === undefined ? undefined : eq(materiais.ativo, filtros.ativo),
            filtros.compradoraId === undefined ? undefined : eq(materiais.compradoraId, filtros.compradoraId),
          ),
        )
        .orderBy(asc(materiais.nome)),
    );
  }

  async buscarPorId(id: number) {
    const [linha] = await this.tenantDb.emTransacao((tx) => this.consulta(tx).where(eq(materiais.id, id)));

    if (!linha) {
      throw new NotFoundException(`Material ${id} não encontrado`);
    }
    return linha;
  }
}
