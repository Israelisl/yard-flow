import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DRIZZLE, Database } from '../../db/db.module';
import { compradoras, materiais } from '../../db/schema';

@Injectable()
export class CompradorasService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  listar(ativo?: boolean) {
    return this.db.query.compradoras.findMany({
      columns: { id: true, nome: true, ativo: true },
      where: ativo === undefined ? undefined : eq(compradoras.ativo, ativo),
      with: {
        transportadora: { columns: { id: true, nome: true } },
        materiais: {
          columns: { id: true, nome: true, ativo: true },
          orderBy: [asc(materiais.nome)],
        },
      },
      orderBy: [asc(compradoras.nome)],
    });
  }

  async buscarPorId(id: number) {
    const linha = await this.db.query.compradoras.findFirst({
      columns: { id: true, nome: true, ativo: true },
      where: eq(compradoras.id, id),
      with: {
        transportadora: { columns: { id: true, nome: true } },
        materiais: {
          columns: { id: true, nome: true, ativo: true },
          orderBy: [asc(materiais.nome)],
        },
      },
    });

    if (!linha) {
      throw new NotFoundException(`Compradora ${id} não encontrada`);
    }
    return linha;
  }
}
