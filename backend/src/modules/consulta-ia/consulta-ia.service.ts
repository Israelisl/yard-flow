import { ForbiddenException, Injectable } from '@nestjs/common';
import { asc, eq, isNotNull } from 'drizzle-orm';
import { cacambas, locais, materiais, subcontratadas } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { DashboardService, paradaDesde, separarTotal, totalSemCorte } from '../dashboard/dashboard.service';
import { CATALOGO_CONSULTAS, classificarPergunta, type IntencaoConsulta } from './consulta-ia.guard';

export interface RespostaConsultaIa {
  ferramenta: IntencaoConsulta;
  bloqueada: boolean;
  resposta: string;
  dados: unknown;
}

const ITENS_NA_RESPOSTA = 10;

function listarItens(textos: string[], total: number) {
  const mostrados = textos.slice(0, ITENS_NA_RESPOSTA);
  return mostrados.join(', ') + (total > mostrados.length ? ` e mais ${total - mostrados.length}` : '');
}

@Injectable()
export class ConsultaIaService {
  // Nunca importa a tabela `usuarios` e expõe apenas as 9 consultas SELECT fechadas e tipadas.
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly dashboardService: DashboardService,
  ) {}

  listarCatalogo(usuario: Pick<UsuarioAutenticado, 'perfil'>) {
    return CATALOGO_CONSULTAS.filter((item) => item.perfisPermitidos.includes(usuario.perfil)).map((item) => ({
      id: item.id,
      perguntaExemplo: item.perguntaExemplo,
    }));
  }

  async responder(
    pergunta: string,
    usuario: Pick<UsuarioAutenticado, 'perfil' | 'tenantId'>,
  ): Promise<RespostaConsultaIa> {
    const { intencao, diasParada, motivoBloqueio } = classificarPergunta(pergunta);

    if (intencao === 'BLOQUEADA_SEGURANCA') {
      return {
        ferramenta: intencao,
        bloqueada: true,
        resposta: motivoBloqueio!,
        dados: null,
      };
    }

    if (intencao === 'NAO_ENTENDI') {
      const disponiveis = this.listarCatalogo(usuario);
      return {
        ferramenta: 'NAO_ENTENDI',
        bloqueada: false,
        resposta: `Não entendi a pergunta. Perguntas disponíveis: ${disponiveis.map((d) => d.perguntaExemplo).join(' | ')}`,
        dados: { perguntasDisponiveis: disponiveis },
      };
    }

    const itemCatalogo = CATALOGO_CONSULTAS.find((c) => c.id === intencao);
    if (itemCatalogo && !itemCatalogo.perfisPermitidos.includes(usuario.perfil)) {
      throw new ForbiddenException({
        message: 'Seu perfil não tem permissão para executar esta consulta.',
        codigo: 'CONSULTA_NAO_AUTORIZADA',
      });
    }

    if (intencao === 'CACAMBAS_BLOQUEADAS') {
      const { oculto, total, itens } = await this.dashboardService.cacambasBloqueadas();
      if (oculto) {
        return {
          ferramenta: intencao,
          bloqueada: false,
          resposta: 'A comparação de peso por NF está desligada na configuração da empresa.',
          dados: { oculto, itens },
        };
      }
      const resposta =
        total === 0
          ? 'Não há nenhuma caçamba bloqueada por divergência de NF no momento.'
          : `Há ${total} caçamba(s) bloqueada(s) por divergência de NF: ${listarItens(
              itens.map((c) => c.numero),
              total,
            )}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: itens };
    }

    if (intencao === 'COLETAS_PROGRAMADAS') {
      const prog = await this.dashboardService.coletasProgramadas(usuario);
      const resposta =
        prog.total === 0
          ? 'Não há coletas programadas em aberto no momento.'
          : `Há ${prog.total} coleta(s) programada(s): ${listarItens(
              prog.itens.map((p) => `${p.cacamba} (${p.dataPrevista})`),
              prog.total,
            )}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: prog };
    }

    if (intencao === 'PARADAS_HA_MAIS_DE_N_DIAS') {
      const paradas = await this.dashboardService.cacambasParadas(diasParada);
      const resposta =
        paradas.total === 0
          ? `Não há caçambas paradas há mais de ${paradas.dias} dia(s).`
          : `Há ${paradas.total} caçamba(s) parada(s) há mais de ${paradas.dias} dia(s): ${listarItens(
              paradas.itens.map((c) => c.numero),
              paradas.total,
            )}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: paradas };
    }

    if (intencao === 'COLETADAS_SEM_NF_VENDA') {
      const semNf = await this.dashboardService.coletadasSemNfVenda(usuario);
      const resposta =
        semNf.total === 0
          ? 'Não há caçambas coletadas com NF de venda pendente.'
          : `Há ${semNf.total} caçamba(s) coletada(s) sem NF de venda: ${listarItens(
              semNf.itens.map((i) => i.cacamba),
              semNf.total,
            )}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: semNf };
    }

    if (intencao === 'MAIS_TEMPO_FORA') {
      const linhas = await this.tenantDb.emTransacao((tx) => {
        const desde = paradaDesde(tx);
        return tx
          .select({
            totalSemCorte,
            numero: cacambas.numero,
            unidadeExterna: subcontratadas.nome,
            material: materiais.nome,
            desde,
          })
          .from(cacambas)
          .innerJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
          .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
          .where(isNotNull(cacambas.subcontratadaId))
          .orderBy(asc(desde))
          .limit(20);
      });
      const { total, itens: lista } = separarTotal(linhas);

      const resposta =
        lista.length === 0
          ? 'Nenhuma caçamba está em unidade externa no momento.'
          : `Há ${total} caçamba(s) fora do pátio, da mais antiga para a mais recente: ${listarItens(
              lista.map((c) => `${c.numero} (${c.unidadeExterna})`),
              total,
            )}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: lista };
    }

    if (intencao === 'ESTOQUE_EXTERNO') {
      const estoque = await this.dashboardService.estoqueSubcontratadas();
      const resposta =
        estoque.total === 0
          ? 'Não há caçambas em unidades externas no momento.'
          : `Total de ${estoque.total} caçamba(s) fora do pátio em ${estoque.subcontratadas.length} unidade(s) externa(s): ${estoque.subcontratadas
              .map((s) => `${s.nome} (${s.total})`)
              .join(', ')}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: estoque };
    }

    if (intencao === 'CACAMBAS_VAZIAS' || intencao === 'CACAMBAS_CHEIAS') {
      const statusAlvo = intencao === 'CACAMBAS_VAZIAS' ? 'VAZIA' : 'CHEIA_P_VENDA';
      const linhas = await this.tenantDb.emTransacao((tx) =>
        tx
          .select({
            totalSemCorte,
            numero: cacambas.numero,
            local: locais.nome,
            material: materiais.nome,
            bloqueada: cacambas.bloqueada,
          })
          .from(cacambas)
          .leftJoin(locais, eq(cacambas.localId, locais.id))
          .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
          .where(eq(cacambas.statusCarga, statusAlvo))
          .orderBy(asc(cacambas.numero))
          .limit(50),
      );
      const { total, itens: lista } = separarTotal(linhas);

      const rotulo = statusAlvo === 'VAZIA' ? 'vazia(s) no pátio' : 'cheia(s) para venda';
      const resposta =
        total === 0
          ? `Não há caçambas ${rotulo} no momento.`
          : `Há ${total} caçamba(s) ${rotulo}: ${listarItens(
              lista.map((c) => c.numero),
              total,
            )}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: lista };
    }

    const resumo = await this.dashboardService.resumo();
    const resposta =
      `Resumo atual: ${resumo.total} caçamba(s) cadastrada(s) — ` +
      `${resumo.porStatus.VAZIA} vazia(s), ${resumo.porStatus.EM_ENCHIMENTO} em enchimento, ` +
      `${resumo.porStatus.CHEIA_P_VENDA} cheia(s) para venda` +
      (resumo.comparacaoPesoAtiva || resumo.bloqueadas > 0 ? ` (${resumo.bloqueadas} bloqueada(s))` : '') +
      ` e ${resumo.porStatus.COLETADA} coletada(s).`;
    return { ferramenta: 'RESUMO_GERAL', bloqueada: false, resposta, dados: resumo };
  }
}
