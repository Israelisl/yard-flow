import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DRIZZLE, Database } from '../../db/db.module';
import { subcontratadas } from '../../db/schema';

@Injectable()
export class SubcontratadasService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  listar(ativo?: boolean) {
    return this.db
      .select()
      .from(subcontratadas)
      .where(ativo === undefined ? undefined : eq(subcontratadas.ativo, ativo))
      .orderBy(asc(subcontratadas.nome));
  }

  async buscarPorId(id: number) {
    const [linha] = await this.db.select().from(subcontratadas).where(eq(subcontratadas.id, id));

    if (!linha) {
      throw new NotFoundException(`Subcontratada ${id} não encontrada`);
    }
    return linha;
  }
}
