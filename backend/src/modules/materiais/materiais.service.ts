import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DRIZZLE, Database } from '../../db/db.module';
import { compradoras, materiais } from '../../db/schema';

@Injectable()
export class MateriaisService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  private consulta() {
    return this.db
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
    return this.consulta()
      .where(
        and(
          filtros.ativo === undefined ? undefined : eq(materiais.ativo, filtros.ativo),
          filtros.compradoraId === undefined ? undefined : eq(materiais.compradoraId, filtros.compradoraId),
        ),
      )
      .orderBy(asc(materiais.nome));
  }

  async buscarPorId(id: number) {
    const [linha] = await this.consulta().where(eq(materiais.id, id));

    if (!linha) {
      throw new NotFoundException(`Material ${id} não encontrado`);
    }
    return linha;
  }
}
