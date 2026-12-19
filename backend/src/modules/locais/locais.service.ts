import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DRIZZLE, Database } from '../../db/db.module';
import { locais } from '../../db/schema';

@Injectable()
export class LocaisService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  listar(ativo?: boolean) {
    return this.db
      .select()
      .from(locais)
      .where(ativo === undefined ? undefined : eq(locais.ativo, ativo))
      .orderBy(asc(locais.nome));
  }

  async buscarPorId(id: number) {
    const [linha] = await this.db.select().from(locais).where(eq(locais.id, id));

    if (!linha) {
      throw new NotFoundException(`Local ${id} não encontrado`);
    }
    return linha;
  }
}
