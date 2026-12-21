import { Injectable } from '@nestjs/common';
import { asc, eq, isNotNull } from 'drizzle-orm';
import { cacambas, locais, materiais, subcontratadas } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { classificarPergunta, type IntencaoConsulta } from './consulta-ia.guard';

export interface RespostaConsultaIa {
  ferramenta: IntencaoConsulta;
  bloqueada: boolean;
  resposta: string;
  dados: unknown;
}

@Injectable()
export class ConsultaIaService {
  // Nunca importa a tabela `usuarios` e expõe apenas consultas SELECT fechadas e tipadas.
  constructor(
    private readonly tenantDb: TenantDbService,
    private readonly dashboardService: DashboardService,
  ) {}

  async responder(pergunta: string): Promise<RespostaConsultaIa> {
    const { intencao, motivoBloqueio } = classificarPergunta(pergunta);

    if (intencao === 'BLOQUEADA_SEGURANCA') {
      return {
        ferramenta: intencao,
        bloqueada: true,
        resposta: motivoBloqueio!,
        dados: null,
      };
    }

    if (intencao === 'CACAMBAS_BLOQUEADAS') {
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
      `${resumo.porStatus.CHEIA_P_VENDA} cheia(s) para venda (${resumo.bloqueadas} bloqueada(s)) e ` +
      `${resumo.porStatus.COLETADA} coletada(s).`;
    return { ferramenta: 'RESUMO_GERAL', bloqueada: false, resposta, dados: resumo };
  }
}
