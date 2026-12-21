import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { subcontratadas } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';

@Injectable()
export class SubcontratadasService {
  constructor(private readonly tenantDb: TenantDbService) {}

  listar(ativo?: boolean) {
    return this.tenantDb.emTransacao((tx) =>
      tx
        .select()
        .from(subcontratadas)
        .where(ativo === undefined ? undefined : eq(subcontratadas.ativo, ativo))
        .orderBy(asc(subcontratadas.nome)),
    );
  }

  async buscarPorId(id: number) {
    const [linha] = await this.tenantDb.emTransacao((tx) =>
      tx.select().from(subcontratadas).where(eq(subcontratadas.id, id)),
    );

    if (!linha) {
      throw new NotFoundException(`Subcontratada ${id} não encontrada`);
    }
    return linha;
  }
}
