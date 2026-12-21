import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { subcontratadas } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';

@Injectable()
export class SubcontratadasService {
  constructor(private readonly tenantDb: TenantDbService) {}

  listar(ativo?: boolean, tipoParceiro?: string) {
    const condicoes = [
      ...(ativo === undefined ? [] : [eq(subcontratadas.ativo, ativo)]),
      ...(tipoParceiro === undefined ? [] : [eq(subcontratadas.tipoParceiro, tipoParceiro)]),
    ];
    return this.tenantDb.emTransacao((tx) =>
      tx
        .select()
        .from(subcontratadas)
        .where(condicoes.length ? and(...condicoes) : undefined)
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
