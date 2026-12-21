import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { compradoras, materiais } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';

@Injectable()
export class CompradorasService {
  constructor(private readonly tenantDb: TenantDbService) {}

  listar(ativo?: boolean) {
    return this.tenantDb.emTransacao((tx) =>
      tx.query.compradoras.findMany({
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
      }),
    );
  }

  async buscarPorId(id: number) {
    const linha = await this.tenantDb.emTransacao((tx) =>
      tx.query.compradoras.findFirst({
        columns: { id: true, nome: true, ativo: true },
        where: eq(compradoras.id, id),
        with: {
          transportadora: { columns: { id: true, nome: true } },
          materiais: {
            columns: { id: true, nome: true, ativo: true },
            orderBy: [asc(materiais.nome)],
          },
        },
      }),
    );

    if (!linha) {
      throw new NotFoundException(`Compradora ${id} não encontrada`);
    }
    return linha;
  }
}
