import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { locais } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';

@Injectable()
export class LocaisService {
  constructor(private readonly tenantDb: TenantDbService) {}

  listar(ativo?: boolean) {
    return this.tenantDb.emTransacao((tx) =>
      tx
        .select()
        .from(locais)
        .where(ativo === undefined ? undefined : eq(locais.ativo, ativo))
        .orderBy(asc(locais.nome)),
    );
  }

  async buscarPorId(id: number) {
    const [linha] = await this.tenantDb.emTransacao((tx) => tx.select().from(locais).where(eq(locais.id, id)));

    if (!linha) {
      throw new NotFoundException(`Local ${id} não encontrado`);
    }
    return linha;
  }
}
