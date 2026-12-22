import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, ne, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { CACAMBA } from '../../common/cadastro/entidades';
import { erroNegocio } from '../../common/cadastro/erro-negocio';
import {
  ehNumeroCacambaDuplicado,
  ehViolacaoFkNoBanco,
  registroEmUso,
  semAlteracaoCadastro,
} from '../../common/cadastro/persistencia';
import {
  cacambas,
  compradoras,
  locais,
  materiais,
  movimentacoes,
  subcontratadas,
  transportadoras,
} from '../../db/schema';
import { obterTenantAtual, TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { excecaoDaViolacao } from '../movimentacoes/erros';
import { validarMovimentacaoInterna } from '../movimentacoes/regras/movimentacao-interna.regras';
import type { AtualizarCacambaDto, CriarCacambaDto } from './dto/cacamba-mutacao.dto';
import { LIMITE_LISTAGEM } from '../../common/dto/paginacao.query';
import { ListarCacambasQuery } from './dto/listar-cacambas.query';

// o mesmo material aparece duas vezes (atual e padrão), então cada junção precisa de um apelido
const materialAtual = alias(materiais, 'material_atual');
const materialPadrao = alias(materiais, 'material_padrao');
const venda = alias(movimentacoes, 'venda');
const estornoDaVenda = alias(movimentacoes, 'estorno_da_venda');

// % e _ são curingas do ILIKE; o usuário digita como texto comum
const escaparCuringas = (texto: string) => texto.replace(/[\\%_]/g, '\\$&');

const ORDEM_NATURAL = [
  sql`regexp_replace(${cacambas.numero}, '[0-9].*$', '')`,
  sql`nullif(regexp_replace(${cacambas.numero}, '[^0-9]', '', 'g'), '')::numeric`,
  asc(cacambas.numero),
];

@Injectable()
export class CacambasService {
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // só a última venda válida conta: NF que faltou numa venda antiga não prende a caçamba já vendida de novo
  private nfPendente(tx: Transacao) {
    const ultimaVendaSemNf = tx
      .select({ semNf: sql<boolean>`${venda.numeroNf} is null` })
      .from(venda)
      .where(
        and(
          eq(venda.cacambaId, cacambas.id),
          eq(venda.tipoOperacao, 'VENDA_COLETA'),
          notExists(
            tx
              .select({ id: estornoDaVenda.id })
              .from(estornoDaVenda)
              .where(eq(estornoDaVenda.estornaMovimentacaoId, venda.id)),
          ),
        ),
      )
      .orderBy(desc(venda.dataHora), desc(venda.criadoEm), desc(venda.id))
      .limit(1);
    return sql<boolean>`(${cacambas.statusCarga} = 'COLETADA' and coalesce(${ultimaVendaSemNf}, false))`;
  }

  private consulta(tx: Transacao) {
    return tx
      .select({
        id: cacambas.id,
        numero: cacambas.numero,
        tipoRecipiente: cacambas.tipoRecipiente,
        perfilUso: cacambas.perfilUso,
        taraPadraoKg: cacambas.taraPadraoKg,
        statusCarga: cacambas.statusCarga,
        bloqueada: cacambas.bloqueada,
        nfPendente: this.nfPendente(tx),
        proprietario: { id: transportadoras.id, nome: transportadoras.nome },
        local: { id: locais.id, nome: locais.nome },
        subcontratada: { id: subcontratadas.id, nome: subcontratadas.nome },
        materialAtual: { id: materialAtual.id, nome: materialAtual.nome },
        materialPadrao: { id: materialPadrao.id, nome: materialPadrao.nome },
        dataAtualizacao: cacambas.dataAtualizacao,
      })
      .from(cacambas)
      .innerJoin(transportadoras, eq(cacambas.proprietarioId, transportadoras.id))
      .leftJoin(locais, eq(cacambas.localId, locais.id))
      .leftJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
      .leftJoin(materialAtual, eq(cacambas.materialAtualId, materialAtual.id))
      .leftJoin(materialPadrao, eq(cacambas.materialPadraoId, materialPadrao.id));
  }

  private async validarProprietario(tx: Transacao, proprietarioId: number) {
    const [transp] = await tx
      .select({ id: transportadoras.id })
      .from(transportadoras)
      .where(eq(transportadoras.id, proprietarioId));
    if (!transp) {
      throw erroNegocio(422, 'PROPRIETARIO_INEXISTENTE', 'Transportadora proprietária informada não encontrada.');
    }
  }

  private async validarMaterialPadrao(tx: Transacao, materialPadraoId: number) {
    const [mat] = await tx
      .select({
        nome: materiais.nome,
        ativo: materiais.ativo,
        permitePoli: materiais.permitePoli,
        compradora: {
          nome: compradoras.nome,
          ativo: compradoras.ativo,
          transportadoraId: compradoras.transportadoraId,
        },
      })
      .from(materiais)
      .innerJoin(compradoras, eq(materiais.compradoraId, compradoras.id))
      .where(eq(materiais.id, materialPadraoId));
    if (!mat) {
      throw erroNegocio(422, 'MATERIAL_INEXISTENTE', 'Material padrão informado não encontrado.');
    }
    return mat;
  }

  private async validarNumeroUnico(tx: Transacao, numero: string, ignorarId?: number) {
    const [achado] = await tx
      .select({ id: cacambas.id })
      .from(cacambas)
      .where(and(eq(cacambas.numero, numero), ignorarId === undefined ? undefined : ne(cacambas.id, ignorarId)))
      .limit(1);
    if (achado) {
      throw erroNegocio(409, 'NUMERO_JA_EXISTE', `Já existe uma caçamba cadastrada com o número ${numero}.`);
    }
  }

  listar(f: ListarCacambasQuery, limite = LIMITE_LISTAGEM, deslocamento = 0) {
    const busca = f.busca?.trim();
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(
          and(
            f.statusCarga ? eq(cacambas.statusCarga, f.statusCarga) : undefined,
            f.perfilUso ? eq(cacambas.perfilUso, f.perfilUso) : undefined,
            f.tipoRecipiente ? eq(cacambas.tipoRecipiente, f.tipoRecipiente) : undefined,
            f.proprietarioId ? eq(cacambas.proprietarioId, f.proprietarioId) : undefined,
            f.localId ? eq(cacambas.localId, f.localId) : undefined,
            f.subcontratadaId ? eq(cacambas.subcontratadaId, f.subcontratadaId) : undefined,
            f.onde === 'PATIO'
              ? isNotNull(cacambas.localId)
              : f.onde === 'UNIDADE_EXTERNA'
                ? isNotNull(cacambas.subcontratadaId)
                : undefined,
            f.materialId ? eq(cacambas.materialAtualId, f.materialId) : undefined,
            f.semMaterial === undefined
              ? undefined
              : f.semMaterial
                ? isNull(cacambas.materialAtualId)
                : isNotNull(cacambas.materialAtualId),
            f.bloqueada === undefined ? undefined : eq(cacambas.bloqueada, f.bloqueada),
            f.nfPendente === undefined ? undefined : eq(this.nfPendente(tx), f.nfPendente),
            busca ? ilike(cacambas.numero, `%${escaparCuringas(busca)}%`) : undefined,
          ),
        )
        .orderBy(...ORDEM_NATURAL)
        .limit(limite)
        .offset(deslocamento),
    );
  }

  async listarPorIds(ids: number[]) {
    if (ids.length === 0) return [];
    return this.tenantDb.emTransacao((tx) =>
      this.consulta(tx)
        .where(inArray(cacambas.id, ids))
        .orderBy(...ORDEM_NATURAL)
        .limit(1000),
    );
  }

  buscarPorId(id: number) {
    return this.tenantDb.emTransacao((tx) => this.buscarNaTransacao(tx, id));
  }

  async buscarNaTransacao(tx: Transacao, id: number) {
    const [linha] = await this.consulta(tx).where(eq(cacambas.id, id));

    if (!linha) {
      throw new NotFoundException(`Caçamba ${id} não encontrada`);
    }
    return linha;
  }

  async criar(dto: CriarCacambaDto, usuarioId: number) {
    if (dto.localId !== undefined && dto.subcontratadaId !== undefined) {
      throw erroNegocio(
        422,
        'LOCAL_E_SUBCONTRATADA_JUNTOS',
        'Informe apenas um local no pátio ou uma unidade externa inicial, não ambos.',
      );
    }

    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        await this.validarNumeroUnico(tx, dto.numero);
        await this.validarProprietario(tx, dto.proprietarioId);
        const material =
          dto.materialPadraoId === undefined ? null : await this.validarMaterialPadrao(tx, dto.materialPadraoId);

        let localId: number | null = null;
        let subcontratadaId: number | null = null;
        let materialAtualId: number | null = null;
        let statusCarga: 'VAZIA' | 'EM_ENCHIMENTO' = 'VAZIA';

        if (dto.subcontratadaId !== undefined) {
          const [sub] = await tx
            .select({ id: subcontratadas.id, nome: subcontratadas.nome, ativo: subcontratadas.ativo })
            .from(subcontratadas)
            .where(eq(subcontratadas.id, dto.subcontratadaId))
            .for('share');
          if (!sub) {
            throw erroNegocio(422, 'UNIDADE_EXTERNA_INEXISTENTE', 'Unidade externa informada não encontrada.');
          }
          if (!sub.ativo) {
            throw erroNegocio(422, 'SUBCONTRATADA_INATIVA', `A unidade externa ${sub.nome} está inativa.`);
          }
          if (dto.perfilUso === 'SOMENTE_FIXA') {
            throw erroNegocio(422, 'CACAMBA_SOMENTE_FIXA', 'Caçamba somente-fixa não pode ficar em unidade externa.');
          }
          subcontratadaId = sub.id;
          statusCarga = 'EM_ENCHIMENTO';
        } else if (dto.localId !== undefined) {
          const [loc] = await tx
            .select({ id: locais.id, nome: locais.nome, funcao: locais.funcao, ativo: locais.ativo })
            .from(locais)
            .where(eq(locais.id, dto.localId))
            .for('share');
          if (!loc) {
            throw erroNegocio(422, 'LOCAL_INEXISTENTE', 'Local informado não encontrado.');
          }
          // a caçamba nova segue a mesma regra de uma vazia que chega ao local pela movimentação interna
          const agora = new Date();
          const violacao = validarMovimentacaoInterna({
            cacamba: { ...dto, statusCarga: 'VAZIA', localAtualId: 0, subcontratadaAtual: null },
            localDestino: loc,
            material: loc.funcao === 'FIXAS' ? material : null,
            agora,
            dataHora: agora,
            dataUltimaMovimentacao: null,
          });
          if (violacao) throw excecaoDaViolacao(violacao);
          localId = loc.id;
          if (loc.funcao === 'FIXAS') {
            statusCarga = 'EM_ENCHIMENTO';
            materialAtualId = dto.materialPadraoId ?? null;
          }
        } else {
          const vaziosAtivos = await tx
            .select({ id: locais.id })
            .from(locais)
            .where(and(eq(locais.funcao, 'VAZIAS_GIRO'), eq(locais.ativo, true)))
            .for('share');
          if (vaziosAtivos.length !== 1) {
            throw erroNegocio(422, 'LOCAL_OBRIGATORIO', 'Informe o local inicial da caçamba.');
          }
          localId = vaziosAtivos[0].id;
        }

        const [criada] = await tx
          .insert(cacambas)
          .values({
            tenantId,
            numero: dto.numero,
            tipoRecipiente: dto.tipoRecipiente,
            perfilUso: dto.perfilUso,
            taraPadraoKg: dto.taraPadraoKg.toFixed(2),
            proprietarioId: dto.proprietarioId,
            localId,
            subcontratadaId,
            materialAtualId,
            materialPadraoId: dto.materialPadraoId ?? null,
            statusCarga,
          })
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'CACAMBA_CRIADA',
            alvoTipo: 'cacambas',
            alvoId: String(criada.id),
            estadoNovo: {
              numero: criada.numero,
              tipoRecipiente: criada.tipoRecipiente,
              perfilUso: criada.perfilUso,
              taraPadraoKg: criada.taraPadraoKg,
              proprietarioId: criada.proprietarioId,
              localId: criada.localId,
              subcontratadaId: criada.subcontratadaId,
              materialPadraoId: criada.materialPadraoId,
              statusCarga: criada.statusCarga,
            },
          },
          tx,
        );
        const [linha] = await this.consulta(tx).where(eq(cacambas.id, criada.id));
        return linha;
      });
    } catch (erro) {
      if (ehNumeroCacambaDuplicado(erro)) {
        throw erroNegocio(409, 'NUMERO_JA_EXISTE', `Já existe uma caçamba cadastrada com o número ${dto.numero}.`);
      }
      throw erro;
    }
  }

  async atualizar(id: number, dto: AtualizarCacambaDto, usuarioId: number) {
    if (
      dto.numero === undefined &&
      dto.tipoRecipiente === undefined &&
      dto.perfilUso === undefined &&
      dto.taraPadraoKg === undefined &&
      dto.proprietarioId === undefined &&
      dto.materialPadraoId === undefined
    ) {
      throw semAlteracaoCadastro();
    }

    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(cacambas).where(eq(cacambas.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Caçamba ${id} não encontrada`);

        // com carga, em unidade externa ou coletada, tipo, perfil e proprietário já decidiram material e destino
        const mudaIdentidade = (['tipoRecipiente', 'perfilUso', 'proprietarioId'] as const).some(
          (campo) => dto[campo] !== undefined && dto[campo] !== atual[campo],
        );
        if (mudaIdentidade && atual.statusCarga !== 'VAZIA') {
          throw erroNegocio(
            409,
            'CACAMBA_EM_USO',
            `A caçamba ${atual.numero} está em uso: tipo, perfil e proprietário só mudam com ela vazia no pátio.`,
          );
        }

        if (dto.numero !== undefined) {
          await this.validarNumeroUnico(tx, dto.numero, id);
        }
        if (dto.proprietarioId !== undefined) {
          await this.validarProprietario(tx, dto.proprietarioId);
        }
        if (dto.materialPadraoId !== undefined && dto.materialPadraoId !== null) {
          await this.validarMaterialPadrao(tx, dto.materialPadraoId);
        }

        const [atualizada] = await tx
          .update(cacambas)
          .set({
            ...(dto.numero !== undefined ? { numero: dto.numero } : {}),
            ...(dto.tipoRecipiente !== undefined ? { tipoRecipiente: dto.tipoRecipiente } : {}),
            ...(dto.perfilUso !== undefined ? { perfilUso: dto.perfilUso } : {}),
            ...(dto.taraPadraoKg !== undefined ? { taraPadraoKg: dto.taraPadraoKg.toFixed(2) } : {}),
            ...(dto.proprietarioId !== undefined ? { proprietarioId: dto.proprietarioId } : {}),
            ...(dto.materialPadraoId !== undefined ? { materialPadraoId: dto.materialPadraoId } : {}),
            versaoBackend: sql`${cacambas.versaoBackend} + 1`,
          })
          .where(eq(cacambas.id, id))
          .returning();

        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'CACAMBA_ATUALIZADA',
            alvoTipo: 'cacambas',
            alvoId: String(id),
            estadoAnterior: {
              numero: atual.numero,
              tipoRecipiente: atual.tipoRecipiente,
              perfilUso: atual.perfilUso,
              taraPadraoKg: atual.taraPadraoKg,
              proprietarioId: atual.proprietarioId,
              materialPadraoId: atual.materialPadraoId,
            },
            estadoNovo: {
              numero: atualizada.numero,
              tipoRecipiente: atualizada.tipoRecipiente,
              perfilUso: atualizada.perfilUso,
              taraPadraoKg: atualizada.taraPadraoKg,
              proprietarioId: atualizada.proprietarioId,
              materialPadraoId: atualizada.materialPadraoId,
            },
          },
          tx,
        );
        const [linha] = await this.consulta(tx).where(eq(cacambas.id, id));
        return linha;
      });
    } catch (erro) {
      if (ehNumeroCacambaDuplicado(erro)) {
        throw erroNegocio(
          409,
          'NUMERO_JA_EXISTE',
          `Já existe uma caçamba cadastrada com o número ${dto.numero ?? ''}.`,
        );
      }
      throw erro;
    }
  }

  async excluir(id: number, usuarioId: number) {
    try {
      return await this.tenantDb.emTransacao(async (tx) => {
        const tenantId = obterTenantAtual()!;
        const [atual] = await tx.select().from(cacambas).where(eq(cacambas.id, id)).for('update');
        if (!atual) throw new NotFoundException(`Caçamba ${id} não encontrada`);

        await tx.delete(cacambas).where(eq(cacambas.id, id));
        await this.auditoria.registrar(
          {
            tenantId,
            autorUsuarioId: usuarioId,
            autorTipo: 'USUARIO',
            acao: 'CACAMBA_EXCLUIDA',
            alvoTipo: 'cacambas',
            alvoId: String(id),
            estadoAnterior: {
              numero: atual.numero,
              tipoRecipiente: atual.tipoRecipiente,
              perfilUso: atual.perfilUso,
              taraPadraoKg: atual.taraPadraoKg,
            },
          },
          tx,
        );
        return { excluido: true, id };
      });
    } catch (erro) {
      if (ehViolacaoFkNoBanco(erro)) throw registroEmUso(CACAMBA);
      throw erro;
    }
  }
}
