import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { COMPRADORA } from '../../common/cadastro/entidades';
import { erroNegocio } from '../../common/cadastro/erro-negocio';
import {
  ehNomeDuplicadoNoBanco,
  ehViolacaoFkNoBanco,
  nomeDuplicado,
  nomeJaUsado,
  registroEmUso,
  semAlteracaoCadastro,
} from '../../common/cadastro/persistencia';
import { compradoras, materiais, transportadoras } from '../../db/schema';
import { obterTenantAtual, TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { AtualizarCompradoraDto, CriarCompradoraDto } from './dto/compradora-mutacao.dto';

@Injectable()
export class CompradorasService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private async validarTransportadora(tx: Transacao, transportadoraId: number) {
    const [transp] = await tx
      .select({ id: transportadoras.id })
      .from(transportadoras)
      .where(eq(transportadoras.id, transportadoraId));
    if (!transp) {
      throw erroNegocio(422, 'TRANSPORTADORA_INEXISTENTE', 'Transportadora informada não encontrada.');
    }
  }

  private async consultarPorId(tx: Transacao, id: number) {
    return tx.query.compradoras.findFirst({
      columns: { id: true, nome: true, ativo: true },
      where: eq(compradoras.id, id),
      with: {
        transportadora: { columns: { id: true, nome: true } },
        materiais: {
          columns: { id: true, nome: true, ativo: true },
          orderBy: [asc(materiais.nome)],
        },
      },
    });
  }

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
    const linha = await this.tenantDb.emTransacao((tx) => this.consultarPorId(tx, id));

    if (!linha) {
      throw new NotFoundException(`Compradora ${id} não encontrada`);
    }
    return linha;
  }

  async criar(dto: CriarCompradoraDto, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const existente = await nomeJaUsado(tx, compradoras, { id: compradoras.id, nome: compradoras.nome }, dto.nome);
        if (existente) throw nomeDuplicado(COMPRADORA, existente.nome);

        await this.validarTransportadora(tx, dto.transportadoraId);

        const [criada] = await tx
          .insert(compradoras)
          .values({ tenantId, nome: dto.nome, transportadoraId: dto.transportadoraId })
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'COMPRADORA_CRIADA',
            alvoTipo: 'compradoras',
            alvoId: String(criada.id),
            estadoNovo: { nome: criada.nome, transportadoraId: criada.transportadoraId, ativo: criada.ativo },
          },
          tx,
        );
        return this.consultarPorId(tx, criada.id);
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(COMPRADORA, dto.nome);
      throw erro;
    }
  }

  async atualizar(id: number, dto: AtualizarCompradoraDto, usuarioId: number) {
    if (dto.nome === undefined && dto.transportadoraId === undefined && dto.ativo === undefined) {
      throw semAlteracaoCadastro();
    }
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(compradoras).where(eq(compradoras.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Compradora ${id} não encontrada`);

        if (dto.nome !== undefined) {
          const existente = await nomeJaUsado(
            tx,
            compradoras,
            { id: compradoras.id, nome: compradoras.nome },
            dto.nome,
            id,
          );
          if (existente) throw nomeDuplicado(COMPRADORA, existente.nome);
        }

        if (dto.transportadoraId !== undefined) {
          await this.validarTransportadora(tx, dto.transportadoraId);
        }

        const [atualizada] = await tx
          .update(compradoras)
          .set({
            ...(dto.nome !== undefined ? { nome: dto.nome } : {}),
            ...(dto.transportadoraId !== undefined ? { transportadoraId: dto.transportadoraId } : {}),
            ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
          })
          .where(eq(compradoras.id, id))
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'COMPRADORA_ATUALIZADA',
            alvoTipo: 'compradoras',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, transportadoraId: atual.transportadoraId, ativo: atual.ativo },
            estadoNovo: {
              nome: atualizada.nome,
              transportadoraId: atualizada.transportadoraId,
              ativo: atualizada.ativo,
            },
          },
          tx,
        );
        return this.consultarPorId(tx, id);
      });
    } catch (erro) {
      if (ehNomeDuplicadoNoBanco(erro)) throw nomeDuplicado(COMPRADORA, dto.nome ?? '');
      throw erro;
    }
  }

  async excluir(id: number, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(compradoras).where(eq(compradoras.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Compradora ${id} não encontrada`);

        await tx.delete(compradoras).where(eq(compradoras.id, id));
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'COMPRADORA_EXCLUIDA',
            alvoTipo: 'compradoras',
            alvoId: String(id),
            estadoAnterior: { nome: atual.nome, transportadoraId: atual.transportadoraId, ativo: atual.ativo },
          },
          tx,
        );
        return { excluido: true, id };
      });
    } catch (erro) {
      if (ehViolacaoFkNoBanco(erro)) throw registroEmUso(COMPRADORA);
      throw erro;
    }
  }
}
