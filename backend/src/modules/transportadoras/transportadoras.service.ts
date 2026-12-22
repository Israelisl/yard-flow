import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { TRANSPORTADORA } from '../../common/cadastro/entidades';
import {
  ehNomeDuplicadoNoBanco,
  ehViolacaoFkNoBanco,
  nomeDuplicado,
  nomeJaUsado,
  registroEmUso,
  semAlteracaoCadastro,
} from '../../common/cadastro/persistencia';
import { transportadoras } from '../../db/schema';
import { obterTenantAtual, TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { AtualizarTransportadoraDto, CriarTransportadoraDto } from './dto/transportadora-mutacao.dto';

@Injectable()
export class TransportadorasService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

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

  async criar(dto: CriarTransportadoraDto, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const existente = await nomeJaUsado(
          tx,
          transportadoras,
          { id: transportadoras.id, nome: transportadoras.nome },
          dto.nome,
        );
        if (existente) throw nomeDuplicado(TRANSPORTADORA, existente.nome);

        const [criada] = await tx.insert(transportadoras).values({ tenantId, nome: dto.nome }).returning();
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'TRANSPORTADORA_CRIADA',
            alvoTipo: 'transportadoras',
            alvoId: String(criada.id),
            estadoNovo: { nome: criada.nome, ativo: criada.ativo },
          },
          tx,
        );
        return criada;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(TRANSPORTADORA, dto.nome);
      throw erro;
    }
  }

  async atualizar(id: number, dto: AtualizarTransportadoraDto, usuarioId: number) {
    if (dto.nome === undefined && dto.ativo === undefined) throw semAlteracaoCadastro();
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(transportadoras).where(eq(transportadoras.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Transportadora ${id} não encontrada`);

        if (dto.nome !== undefined) {
          const existente = await nomeJaUsado(
            tx,
            transportadoras,
            { id: transportadoras.id, nome: transportadoras.nome },
            dto.nome,
            id,
          );
          if (existente) throw nomeDuplicado(TRANSPORTADORA, existente.nome);
        }

        const [atualizada] = await tx
          .update(transportadoras)
          .set({
            ...(dto.nome !== undefined ? { nome: dto.nome } : {}),
            ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
          })
          .where(eq(transportadoras.id, id))
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'TRANSPORTADORA_ATUALIZADA',
            alvoTipo: 'transportadoras',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, ativo: atual.ativo },
            estadoNovo: { nome: atualizada.nome, ativo: atualizada.ativo },
          },
          tx,
        );
        return atualizada;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(TRANSPORTADORA, dto.nome ?? '');
      throw erro;
    }
  }

  async excluir(id: number, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(transportadoras).where(eq(transportadoras.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Transportadora ${id} não encontrada`);

        await tx.delete(transportadoras).where(eq(transportadoras.id, id));
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'TRANSPORTADORA_EXCLUIDA',
            alvoTipo: 'transportadoras',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, ativo: atual.ativo },
          },
          tx,
        );
        return { excluido: true, id };
      });
    } catch (erro) {
      if (ehViolacaoFkNoBanco(erro)) throw registroEmUso(TRANSPORTADORA);
      throw erro;
    }
  }
}
