import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { UNIDADE_EXTERNA } from '../../common/cadastro/entidades';
import { erroNegocio } from '../../common/cadastro/erro-negocio';
import {
  ehNomeDuplicadoNoBanco,
  ehViolacaoFkNoBanco,
  nomeDuplicado,
  nomeJaUsado,
  registroEmUso,
  semAlteracaoCadastro,
} from '../../common/cadastro/persistencia';
import { cacambas, subcontratadas } from '../../db/schema';
import { obterTenantAtual, TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { AtualizarSubcontratadaDto, CriarSubcontratadaDto } from './dto/subcontratada-mutacao.dto';

@Injectable()
export class SubcontratadasService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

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
      throw new NotFoundException(`Unidade externa ${id} não encontrada`);
    }
    return linha;
  }

  async criar(dto: CriarSubcontratadaDto, usuarioId: number) {
    const tipoParceiro = dto.tipoParceiro ?? 'UNIDADE_EXTERNA';
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const existente = await nomeJaUsado(
          tx,
          subcontratadas,
          { id: subcontratadas.id, nome: subcontratadas.nome },
          dto.nome,
        );
        if (existente) throw nomeDuplicado(UNIDADE_EXTERNA, existente.nome);

        const [criada] = await tx.insert(subcontratadas).values({ tenantId, nome: dto.nome, tipoParceiro }).returning();
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'UNIDADE_EXTERNA_CRIADA',
            alvoTipo: 'subcontratadas',
            alvoId: String(criada.id),
            estadoNovo: { nome: criada.nome, tipoParceiro: criada.tipoParceiro, ativo: criada.ativo },
          },
          tx,
        );
        return criada;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(UNIDADE_EXTERNA, dto.nome);
      throw erro;
    }
  }

  async atualizar(id: number, dto: AtualizarSubcontratadaDto, usuarioId: number) {
    if (dto.nome === undefined && dto.tipoParceiro === undefined && dto.ativo === undefined) {
      throw semAlteracaoCadastro();
    }
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(subcontratadas).where(eq(subcontratadas.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Unidade externa ${id} não encontrada`);

        if (dto.nome !== undefined) {
          const existente = await nomeJaUsado(
            tx,
            subcontratadas,
            { id: subcontratadas.id, nome: subcontratadas.nome },
            dto.nome,
            id,
          );
          if (existente) throw nomeDuplicado(UNIDADE_EXTERNA, existente.nome);
        }

        if (dto.ativo === false && atual.ativo) {
          const [ocupante] = await tx
            .select({ numero: cacambas.numero })
            .from(cacambas)
            .where(eq(cacambas.subcontratadaId, id))
            .limit(1);
          if (ocupante) {
            throw erroNegocio(
              409,
              'UNIDADE_EXTERNA_EM_USO',
              `A unidade externa ${atual.nome} tem caçamba (${ocupante.numero}) e não pode ser desativada: registre o retorno antes.`,
            );
          }
        }

        const [atualizada] = await tx
          .update(subcontratadas)
          .set({
            ...(dto.nome !== undefined ? { nome: dto.nome } : {}),
            ...(dto.tipoParceiro !== undefined ? { tipoParceiro: dto.tipoParceiro } : {}),
            ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
          })
          .where(eq(subcontratadas.id, id))
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'UNIDADE_EXTERNA_ATUALIZADA',
            alvoTipo: 'subcontratadas',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, tipoParceiro: atual.tipoParceiro, ativo: atual.ativo },
            estadoNovo: { nome: atualizada.nome, tipoParceiro: atualizada.tipoParceiro, ativo: atualizada.ativo },
          },
          tx,
        );
        return atualizada;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(UNIDADE_EXTERNA, dto.nome ?? '');
      throw erro;
    }
  }

  async excluir(id: number, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(subcontratadas).where(eq(subcontratadas.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Unidade externa ${id} não encontrada`);

        await tx.delete(subcontratadas).where(eq(subcontratadas.id, id));
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'UNIDADE_EXTERNA_EXCLUIDA',
            alvoTipo: 'subcontratadas',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, tipoParceiro: atual.tipoParceiro, ativo: atual.ativo },
          },
          tx,
        );
        return { excluido: true, id };
      });
    } catch (erro) {
      if (ehViolacaoFkNoBanco(erro)) throw registroEmUso(UNIDADE_EXTERNA);
      throw erro;
    }
  }
}
