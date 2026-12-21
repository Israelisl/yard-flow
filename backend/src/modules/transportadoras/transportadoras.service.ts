import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { transportadoras } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';

@Injectable()
export class TransportadorasService {
  constructor(private readonly tenantDb: TenantDbService) {}

  listar(ativo?: boolean) {
    return this.tenantDb.emTransacao((tx) =>
      tx
        .select()
        .from(transportadoras)
        .where(ativo === undefined ? undefined : eq(transportadoras.ativo, ativo))
        .orderBy(asc(transportadoras.nome)),
    );
  }

  async buscarPorId(id: number) {
    const [linha] = await this.tenantDb.emTransacao((tx) =>
      tx.select().from(transportadoras).where(eq(transportadoras.id, id)),
    );

    if (!linha) {
      throw new NotFoundException(`Transportadora ${id} não encontrada`);
    }
    return linha;
  }
}
