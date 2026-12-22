import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, notInArray } from 'drizzle-orm';
import { LOCAL } from '../../common/cadastro/entidades';
import { erroNegocio } from '../../common/cadastro/erro-negocio';
import {
  ehNomeDuplicadoNoBanco,
  ehViolacaoFkNoBanco,
  nomeDuplicado,
  nomeJaUsado,
  registroEmUso,
  semAlteracaoCadastro,
} from '../../common/cadastro/persistencia';
import { cacambas, locais } from '../../db/schema';
import { obterTenantAtual, TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { AtualizarLocalDto, CriarLocalDto } from './dto/local-mutacao.dto';

/** Que caçamba pode estar em cada local: vale ao trocar a função de um local ocupado e ao estornar para ele. */
export const STATUS_POR_FUNCAO: Record<
  typeof locais.$inferSelect.funcao,
  Array<typeof cacambas.$inferSelect.statusCarga>
> = {
  VAZIAS_GIRO: ['VAZIA'],
  FIXAS: ['EM_ENCHIMENTO'],
  CHEIAS_VENDA: ['CHEIA_P_VENDA'],
  MISTO: ['VAZIA', 'EM_ENCHIMENTO', 'CHEIA_P_VENDA'],
  FORA_OPERACAO: ['COLETADA'],
};

@Injectable()
export class LocaisService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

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

  async criar(dto: CriarLocalDto, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const existente = await nomeJaUsado(tx, locais, { id: locais.id, nome: locais.nome }, dto.nome);
        if (existente) throw nomeDuplicado(LOCAL, existente.nome);

        const [criado] = await tx.insert(locais).values({ tenantId, nome: dto.nome, funcao: dto.funcao }).returning();
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'LOCAL_CRIADO',
            alvoTipo: 'locais',
            alvoId: String(criado.id),
            estadoNovo: { nome: criado.nome, funcao: criado.funcao, ativo: criado.ativo },
          },
          tx,
        );
        return criado;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(LOCAL, dto.nome);
      throw erro;
    }
  }

  async atualizar(id: number, dto: AtualizarLocalDto, usuarioId: number) {
    if (dto.nome === undefined && dto.funcao === undefined && dto.ativo === undefined) throw semAlteracaoCadastro();
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(locais).where(eq(locais.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Local ${id} não encontrado`);

        if (dto.nome !== undefined) {
          const existente = await nomeJaUsado(tx, locais, { id: locais.id, nome: locais.nome }, dto.nome, id);
          if (existente) throw nomeDuplicado(LOCAL, existente.nome);
        }

        const desativa = dto.ativo === false && atual.ativo;
        const mudaFuncao = dto.funcao !== undefined && dto.funcao !== atual.funcao;
        if (desativa || mudaFuncao) {
          const [ocupante] = await tx
            .select({ numero: cacambas.numero })
            .from(cacambas)
            .where(
              and(
                eq(cacambas.localId, id),
                desativa ? undefined : notInArray(cacambas.statusCarga, STATUS_POR_FUNCAO[dto.funcao!]),
              ),
            )
            .limit(1);
          if (ocupante) {
            throw erroNegocio(
              409,
              'LOCAL_EM_USO',
              `O local ${atual.nome} tem caçamba (${ocupante.numero}) e não pode ser ${desativa ? 'desativado' : 'mudado para essa função'}: movimente as caçambas antes.`,
            );
          }
        }

        const [atualizado] = await tx
          .update(locais)
          .set({
            ...(dto.nome !== undefined ? { nome: dto.nome } : {}),
            ...(dto.funcao !== undefined ? { funcao: dto.funcao } : {}),
            ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
          })
          .where(eq(locais.id, id))
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'LOCAL_ATUALIZADO',
            alvoTipo: 'locais',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, funcao: atual.funcao, ativo: atual.ativo },
            estadoNovo: { nome: atualizado.nome, funcao: atualizado.funcao, ativo: atualizado.ativo },
          },
          tx,
        );
        return atualizado;
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(LOCAL, dto.nome ?? '');
      throw erro;
    }
  }

  async excluir(id: number, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(locais).where(eq(locais.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Local ${id} não encontrado`);

        await tx.delete(locais).where(eq(locais.id, id));
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'LOCAL_EXCLUIDO',
            alvoTipo: 'locais',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, funcao: atual.funcao, ativo: atual.ativo },
          },
          tx,
        );
        return { excluido: true, id };
      });
    } catch (erro) {
      if (ehViolacaoFkNoBanco(erro)) throw registroEmUso(LOCAL);
      throw erro;
    }
  }
}
