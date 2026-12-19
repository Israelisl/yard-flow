import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DRIZZLE, Database } from '../../db/db.module';
import { transportadoras } from '../../db/schema';

@Injectable()
export class TransportadorasService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  listar(ativo?: boolean) {
    return this.db
      .select()
      .from(transportadoras)
      .where(ativo === undefined ? undefined : eq(transportadoras.ativo, ativo))
      .orderBy(asc(transportadoras.nome));
  }

  async buscarPorId(id: number) {
    const [linha] = await this.db.select().from(transportadoras).where(eq(transportadoras.id, id));

    if (!linha) {
      throw new NotFoundException(`Transportadora ${id} não encontrada`);
    }
    return linha;
  }
}
