import { ForbiddenException, Injectable } from '@nestjs/common';
import { asc, eq, isNotNull } from 'drizzle-orm';
import { cacambas, configuracoesEmpresa, locais, materiais, subcontratadas } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { DashboardService } from '../dashboard/dashboard.service';
import { CATALOGO_CONSULTAS, classificarPergunta, type IntencaoConsulta } from './consulta-ia.guard';

export interface RespostaConsultaIa {
  ferramenta: IntencaoConsulta;
  bloqueada: boolean;
  resposta: string;
  dados: unknown;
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
      const [cfg] = await this.tenantDb.emTransacao((tx) =>
        tx
          .select({ comparacaoPesoAtiva: configuracoesEmpresa.comparacaoPesoAtiva })
          .from(configuracoesEmpresa)
          .limit(1),
      );
      if (cfg && !cfg.comparacaoPesoAtiva) {
        return {
          ferramenta: intencao,
          bloqueada: false,
          resposta: 'A comparação de peso por NF está desligada na configuração da empresa.',
          dados: { oculto: true, itens: [] },
        };
      }

      const lista = await this.tenantDb.emTransacao((tx) =>
        tx
          .select({
            numero: cacambas.numero,
            local: locais.nome,
            material: materiais.nome,
            dataAtualizacao: cacambas.dataAtualizacao,
          })
          .from(cacambas)
          .leftJoin(locais, eq(cacambas.localId, locais.id))
          .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
          .where(eq(cacambas.bloqueada, true))
          .orderBy(asc(cacambas.dataAtualizacao))
          .limit(50),
      );

      const resposta =
        lista.length === 0
          ? 'Não há nenhuma caçamba bloqueada por divergência de NF no momento.'
          : `Há ${lista.length} caçamba(s) bloqueada(s) por divergência de NF: ${lista.map((c) => c.numero).join(', ')}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: lista };
    }

    if (intencao === 'COLETAS_PROGRAMADAS') {
      const prog = await this.dashboardService.coletasProgramadas(usuario);
      const resposta =
        prog.total === 0
          ? 'Não há coletas programadas em aberto no momento.'
          : `Há ${prog.total} coleta(s) programada(s): ${prog.itens
              .slice(0, 10)
              .map((p) => `${p.cacamba} (${p.dataPrevista})`)
              .join(', ')}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: prog };
    }

    if (intencao === 'PARADAS_HA_MAIS_DE_N_DIAS') {
      const paradas = await this.dashboardService.cacambasParadas(diasParada);
      const resposta =
        paradas.total === 0
          ? `Não há caçambas paradas há mais de ${paradas.dias} dia(s).`
          : `Há ${paradas.total} caçamba(s) parada(s) há mais de ${paradas.dias} dia(s): ${paradas.itens
              .slice(0, 10)
              .map((c) => c.numero)
              .join(', ')}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: paradas };
    }

    if (intencao === 'COLETADAS_SEM_NF_VENDA') {
      const semNf = await this.dashboardService.coletadasSemNfVenda(usuario);
      const resposta =
        semNf.total === 0
          ? 'Não há caçambas coletadas com NF de venda pendente.'
          : `Há ${semNf.total} caçamba(s) coletada(s) sem NF de venda: ${semNf.itens
              .slice(0, 10)
              .map((i) => i.cacamba)
              .join(', ')}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: semNf };
    }

    if (intencao === 'MAIS_TEMPO_FORA') {
      const lista = await this.tenantDb.emTransacao((tx) =>
        tx
          .select({
            numero: cacambas.numero,
            unidadeExterna: subcontratadas.nome,
            material: materiais.nome,
            desde: cacambas.dataAtualizacao,
          })
          .from(cacambas)
          .innerJoin(subcontratadas, eq(cacambas.subcontratadaId, subcontratadas.id))
          .leftJoin(materiais, eq(cacambas.materialAtualId, materiais.id))
          .where(isNotNull(cacambas.subcontratadaId))
          .orderBy(asc(cacambas.dataAtualizacao))
          .limit(20),
      );

      const resposta =
        lista.length === 0
          ? 'Nenhuma caçamba está em unidade externa no momento.'
          : `Caçambas há mais tempo fora do pátio (${lista.length} exibida(s)): ${lista
              .slice(0, 5)
              .map((c) => `${c.numero} (${c.unidadeExterna})`)
              .join(', ')}.`;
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
      const lista = await this.tenantDb.emTransacao((tx) =>
        tx
          .select({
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

      const rotulo = statusAlvo === 'VAZIA' ? 'vazia(s) no pátio' : 'cheia(s) para venda';
      const resposta =
        lista.length === 0
          ? `Não há caçambas ${rotulo} no momento.`
          : `Há ${lista.length} caçamba(s) ${rotulo}: ${lista
              .slice(0, 10)
              .map((c) => c.numero)
              .join(', ')}.`;
      return { ferramenta: intencao, bloqueada: false, resposta, dados: lista };
    }

    const resumo = await this.dashboardService.resumo();
    const resposta =
      `Resumo atual: ${resumo.total} caçamba(s) cadastrada(s) — ` +
      `${resumo.porStatus.VAZIA} vazia(s), ${resumo.porStatus.EM_ENCHIMENTO} em enchimento, ` +
      `${resumo.porStatus.CHEIA_P_VENDA} cheia(s) para venda` +
      (resumo.comparacaoPesoAtiva ? ` (${resumo.bloqueadas} bloqueada(s))` : '') +
      ` e ${resumo.porStatus.COLETADA} coletada(s).`;
    return { ferramenta: 'RESUMO_GERAL', bloqueada: false, resposta, dados: resumo };
  }
}
