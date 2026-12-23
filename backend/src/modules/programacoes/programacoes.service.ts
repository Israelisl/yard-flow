import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import { cacambas, compradoras, locais, materiais, programacoesColeta, usuarios } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CriarProgramacaoDto } from './dto/criar-programacao.dto';
import { LIMITE_LISTAGEM } from '../../common/dto/paginacao.query';
import { ListarProgramacoesQuery } from './dto/listar-programacoes.query';

function erroPgUnico(erro: unknown): boolean {
  if (!erro || typeof erro !== 'object') return false;
  const e = erro as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
}

@Injectable()
export class ProgramacoesService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private consulta(tx: Transacao) {
    return tx
      .select({
        id: programacoesColeta.id,
        dataPrevista: programacoesColeta.dataPrevista,
        status: programacoesColeta.status,
        observacao: programacoesColeta.observacao,
        concluidaPorMovimentacaoId: programacoesColeta.concluidaPorMovimentacaoId,
        criadoEm: programacoesColeta.criadoEm,
        cacamba: {
          id: cacambas.id,
          numero: cacambas.numero,
          statusCarga: cacambas.statusCarga,
        },
        compradora: {
          id: compradoras.id,
          nome: compradoras.nome,
        },
        material: {
          id: materiais.id,
          nome: materiais.nome,
        },
        local: {
          id: locais.id,
          nome: locais.nome,
        },
        criadoPor: {
          id: usuarios.id,
          nome: usuarios.nome,
        },
      })
      .from(programacoesColeta)
      .innerJoin(cacambas, eq(programacoesColeta.cacambaId, cacambas.id))
      .innerJoin(compradoras, eq(programacoesColeta.compradoraId, compradoras.id))
      .innerJoin(usuarios, eq(programacoesColeta.criadoPorId, usuarios.id))
      .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
      .leftJoin(locais, eq(cacambas.localId, locais.id));
  }

  async listar(filtro: ListarProgramacoesQuery) {
    // o corte fica com as mais recentes; a resposta continua em ordem de data
    const recentes = await this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(
          and(
            filtro.dataPrevista ? eq(programacoesColeta.dataPrevista, filtro.dataPrevista) : undefined,
            filtro.status ? eq(programacoesColeta.status, filtro.status) : undefined,
            filtro.compradoraId ? eq(programacoesColeta.compradoraId, filtro.compradoraId) : undefined,
          ),
        )
        .orderBy(desc(programacoesColeta.dataPrevista), asc(programacoesColeta.id))
        .limit(filtro.limite ?? LIMITE_LISTAGEM)
        .offset(filtro.deslocamento ?? 0),
    );
    return recentes.reverse();
  }

  private async buscarPorId(tx: Transacao, id: number) {
    const [linha] = await this.consulta(tx).where(eq(programacoesColeta.id, id));
    return linha;
  }

  async criar(dto: CriarProgramacaoDto, usuarioId: number, agora = new Date()) {
    const hoje = agora.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    if (dto.dataPrevista < hoje) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        codigo: 'DATA_PREVISTA_NO_PASSADO',
        message: 'A data prevista da coleta não pode ser anterior a hoje.',
      });
    }
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const [cacamba] = await tx.select().from(cacambas).where(eq(cacambas.id, dto.cacambaId)).for('update');
        if (!cacamba) {
          throw new NotFoundException({
            statusCode: 404,
            error: 'Not Found',
            codigo: 'CACAMBA_NAO_ENCONTRADA',
            message: `Caçamba ${dto.cacambaId} não encontrada.`,
          });
        }
        if (cacamba.statusCarga !== 'CHEIA_P_VENDA') {
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            codigo: 'CACAMBA_NAO_ESTA_CHEIA',
            message: `A caçamba ${cacamba.numero} não está cheia para venda.`,
          });
        }
        if (cacamba.bloqueada) {
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            codigo: 'CACAMBA_BLOQUEADA_PARA_PROGRAMACAO',
            message: `A caçamba ${cacamba.numero} está bloqueada por divergência de NF e não pode entrar na programação.`,
          });
        }

        const [compradora] = await tx.select().from(compradoras).where(eq(compradoras.id, dto.compradoraId));
        if (!compradora) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            error: 'Unprocessable Entity',
            codigo: 'COMPRADORA_NAO_ENCONTRADA',
            message: `Compradora ${dto.compradoraId} não encontrada.`,
          });
        }
        if (!compradora.ativo) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            error: 'Unprocessable Entity',
            codigo: 'COMPRADORA_INATIVA',
            message: `A compradora ${compradora.nome} está inativa.`,
          });
        }
        if (cacamba.materialAtualId !== null) {
          const [material] = await tx.select().from(materiais).where(eq(materiais.id, cacamba.materialAtualId));
          if (material && material.compradoraId !== compradora.id) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              error: 'Unprocessable Entity',
              codigo: 'COMPRADORA_DE_OUTRO_MATERIAL',
              message: `A compradora ${compradora.nome} não compra ${material.nome}, o material da caçamba ${cacamba.numero}.`,
            });
          }
        }

        const [ativa] = await tx
          .select({ id: programacoesColeta.id })
          .from(programacoesColeta)
          .where(and(eq(programacoesColeta.cacambaId, cacamba.id), eq(programacoesColeta.status, 'AGENDADA')))
          .limit(1);
        if (ativa) {
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            codigo: 'CACAMBA_JA_PROGRAMADA',
            message: `A caçamba ${cacamba.numero} já possui uma coleta agendada ativa.`,
          });
        }

        const [criada] = await tx
          .insert(programacoesColeta)
          .values({
            tenantId: cacamba.tenantId,
            dataPrevista: dto.dataPrevista,
            cacambaId: cacamba.id,
            compradoraId: compradora.id,
            status: 'AGENDADA',
            observacao: dto.observacao ?? null,
            criadoPorId: usuarioId,
          })
          .returning({ id: programacoesColeta.id });

        await this.auditoria.registrar(
          {
            tenantId: cacamba.tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'PROGRAMACAO_CRIADA',
            alvoTipo: 'programacoes_coleta',
            alvoId: String(criada.id),
            estadoNovo: { cacamba: cacamba.numero, compradora: compradora.nome, dataPrevista: dto.dataPrevista },
          },
          tx,
        );
        return this.buscarPorId(tx, criada.id);
      });
    } catch (erro) {
      if (erroPgUnico(erro)) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          codigo: 'CACAMBA_JA_PROGRAMADA',
          message: 'Esta caçamba já possui uma coleta agendada ativa.',
        });
      }
      throw erro;
    }
  }

  async cancelar(id: number, usuarioId: number) {
    return this.tenantDb.emTransacao(async (tx) => {
      const [prog] = await tx.select().from(programacoesColeta).where(eq(programacoesColeta.id, id)).for('update');
      if (!prog) {
        throw new NotFoundException({
          statusCode: 404,
          error: 'Not Found',
          codigo: 'PROGRAMACAO_NAO_ENCONTRADA',
          message: `Programação ${id} não encontrada.`,
        });
      }
      if (prog.status !== 'AGENDADA') {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          codigo: 'PROGRAMACAO_NAO_ESTA_AGENDADA',
          message: 'Apenas programações agendadas podem ser canceladas.',
        });
      }

      await tx
        .update(programacoesColeta)
        .set({ status: 'CANCELADA', atualizadoEm: new Date() })
        .where(eq(programacoesColeta.id, prog.id));

      await this.auditoria.registrar(
        {
          tenantId: prog.tenantId,
          autorUsuarioId: usuarioId,
          autorTipo: 'USUARIO',
          acao: 'PROGRAMACAO_CANCELADA',
          alvoTipo: 'programacoes_coleta',
          alvoId: String(prog.id),
          estadoAnterior: { status: prog.status, dataPrevista: prog.dataPrevista },
          estadoNovo: { status: 'CANCELADA' },
        },
        tx,
      );
      return this.buscarPorId(tx, id);
    });
  }
}
