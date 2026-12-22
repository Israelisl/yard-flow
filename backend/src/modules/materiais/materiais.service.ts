import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { MATERIAL } from '../../common/cadastro/entidades';
import { erroNegocio } from '../../common/cadastro/erro-negocio';
import {
  ehNomeDuplicadoNoBanco,
  ehViolacaoFkNoBanco,
  nomeDuplicado,
  nomeJaUsado,
  registroEmUso,
  semAlteracaoCadastro,
} from '../../common/cadastro/persistencia';
import { compradoras, materiais } from '../../db/schema';
import { obterTenantAtual, TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { AtualizarMaterialDto, CriarMaterialDto } from './dto/material-mutacao.dto';

@Injectable()
export class MateriaisService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private consulta(tx: Transacao) {
    return tx
      .select({
        id: materiais.id,
        nome: materiais.nome,
        ativo: materiais.ativo,
        compradoraId: materiais.compradoraId,
        compradora: compradoras.nome,
        permitePoli: materiais.permitePoli,
        materialNaColetaId: materiais.materialNaColetaId,
      })
      .from(materiais)
      .innerJoin(compradoras, eq(materiais.compradoraId, compradoras.id));
  }

  private async validarCompradora(tx: Transacao, compradoraId: number) {
    const [comp] = await tx.select({ id: compradoras.id }).from(compradoras).where(eq(compradoras.id, compradoraId));
    if (!comp) {
      throw erroNegocio(422, 'COMPRADORA_INEXISTENTE', 'Compradora informada não encontrada.');
    }
  }

  private async validarMaterialColeta(tx: Transacao, materialNaColetaId: number, proprioId?: number) {
    if (proprioId !== undefined && materialNaColetaId === proprioId) {
      throw erroNegocio(422, 'MATERIAL_COLETA_INVALIDO', 'Um material não pode apontar para si mesmo na coleta.');
    }
    const [mat] = await tx.select({ id: materiais.id }).from(materiais).where(eq(materiais.id, materialNaColetaId));
    if (!mat) {
      throw erroNegocio(422, 'MATERIAL_COLETA_INVALIDO', 'Material de coleta informado não encontrado.');
    }
  }

  listar(filtros: { ativo?: boolean; compradoraId?: number }) {
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(
          and(
            filtros.ativo === undefined ? undefined : eq(materiais.ativo, filtros.ativo),
            filtros.compradoraId === undefined ? undefined : eq(materiais.compradoraId, filtros.compradoraId),
          ),
        )
        .orderBy(asc(materiais.nome)),
    );
  }

  async buscarPorId(id: number) {
    const [linha] = await this.tenantDb.emTransacao((tx) => this.consulta(tx).where(eq(materiais.id, id)));

    if (!linha) {
      throw new NotFoundException(`Material ${id} não encontrado`);
    }
    return linha;
  }

  async criar(dto: CriarMaterialDto, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const existente = await nomeJaUsado(tx, materiais, { id: materiais.id, nome: materiais.nome }, dto.nome);
        if (existente) throw nomeDuplicado(MATERIAL, existente.nome);

        await this.validarCompradora(tx, dto.compradoraId);
        if (dto.materialNaColetaId !== undefined && dto.materialNaColetaId !== null) {
          await this.validarMaterialColeta(tx, dto.materialNaColetaId);
        }

        const [criado] = await tx
          .insert(materiais)
          .values({
            tenantId,
            nome: dto.nome,
            compradoraId: dto.compradoraId,
            permitePoli: dto.permitePoli ?? true,
            materialNaColetaId: dto.materialNaColetaId ?? null,
          })
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'MATERIAL_CRIADO',
            alvoTipo: 'materiais',
            alvoId: String(criado.id),
            estadoNovo: {
              nome: criado.nome,
              compradoraId: criado.compradoraId,
              permitePoli: criado.permitePoli,
              materialNaColetaId: criado.materialNaColetaId,
              ativo: criado.ativo,
            },
          },
          tx,
        );
        const [linha] = await this.consulta(tx).where(eq(materiais.id, criado.id));
        return linha;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(MATERIAL, dto.nome);
      throw erro;
    }
  }

  async atualizar(id: number, dto: AtualizarMaterialDto, usuarioId: number) {
    if (
      dto.nome === undefined &&
      dto.compradoraId === undefined &&
      dto.permitePoli === undefined &&
      dto.materialNaColetaId === undefined &&
      dto.ativo === undefined
    ) {
      throw semAlteracaoCadastro();
    }
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(materiais).where(eq(materiais.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Material ${id} não encontrado`);

        if (dto.nome !== undefined) {
          const existente = await nomeJaUsado(tx, materiais, { id: materiais.id, nome: materiais.nome }, dto.nome, id);
          if (existente) throw nomeDuplicado(MATERIAL, existente.nome);
        }

        if (dto.compradoraId !== undefined) {
          await this.validarCompradora(tx, dto.compradoraId);
        }

        if (dto.materialNaColetaId !== undefined && dto.materialNaColetaId !== null) {
          await this.validarMaterialColeta(tx, dto.materialNaColetaId, id);
        }

        const [atualizado] = await tx
          .update(materiais)
          .set({
            ...(dto.nome !== undefined ? { nome: dto.nome } : {}),
            ...(dto.compradoraId !== undefined ? { compradoraId: dto.compradoraId } : {}),
            ...(dto.permitePoli !== undefined ? { permitePoli: dto.permitePoli } : {}),
            ...(dto.materialNaColetaId !== undefined ? { materialNaColetaId: dto.materialNaColetaId } : {}),
            ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
          })
          .where(eq(materiais.id, id))
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'MATERIAL_ATUALIZADO',
            alvoTipo: 'materiais',
            alvoId: String(id),
            estadoAnterior: {
              nome: atual.nome,
              compradoraId: atual.compradoraId,
              permitePoli: atual.permitePoli,
              materialNaColetaId: atual.materialNaColetaId,
              ativo: atual.ativo,
            },
            estadoNovo: {
              nome: atualizado.nome,
              compradoraId: atualizado.compradoraId,
              permitePoli: atualizado.permitePoli,
              materialNaColetaId: atualizado.materialNaColetaId,
              ativo: atualizado.ativo,
            },
          },
          tx,
        );
        const [linha] = await this.consulta(tx).where(eq(materiais.id, id));
        return linha;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(MATERIAL, dto.nome ?? '');
      throw erro;
    }
  }

  async excluir(id: number, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(materiais).where(eq(materiais.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Material ${id} não encontrado`);

        await tx.delete(materiais).where(eq(materiais.id, id));
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'MATERIAL_EXCLUIDO',
            alvoTipo: 'materiais',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, compradoraId: atual.compradoraId, ativo: atual.ativo },
          },
          tx,
        );
        return { excluido: true, id };
      });
    } catch (erro) {
      if (ehViolacaoFkNoBanco(erro)) throw registroEmUso(MATERIAL);
      throw erro;
    }
  }
}
