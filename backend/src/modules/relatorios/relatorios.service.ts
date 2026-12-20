import { Injectable } from '@nestjs/common';
import { CacambasService } from '../cacambas/cacambas.service';
import { ListarCacambasQuery } from '../cacambas/dto/listar-cacambas.query';
import { DashboardService } from '../dashboard/dashboard.service';
import { MovimentacoesService } from '../movimentacoes/movimentacoes.service';
import { ListarMovimentacoesQuery } from '../movimentacoes/dto/listar-movimentacoes.query';
import { gerarXlsxEmMemoria, type ValorCelula } from './xlsx';

@Injectable()
export class RelatoriosService {
  constructor(
    private readonly cacambasService: CacambasService,
    private readonly dashboardService: DashboardService,
    private readonly movimentacoesService: MovimentacoesService,
  ) {}

  async exportarCacambas(filtro: ListarCacambasQuery): Promise<Buffer> {
    const lista = await this.cacambasService.listar(filtro);
    const linhas = lista.map((c) => [
      c.numero,
      c.tipoRecipiente,
      c.perfilUso,
      c.statusCarga,
      c.bloqueada ? 'SIM' : 'NÃO',
      c.local?.nome ?? '',
      c.subcontratada?.nome ?? '',
      c.materialAtual?.nome ?? '',
      c.taraPadraoKg,
    ]);
    return gerarXlsxEmMemoria(
      'Cacambas',
      ['Número', 'Tipo', 'Perfil', 'Situação', 'Bloqueada', 'Local', 'Subcontratada', 'Material', 'Tara (kg)'],
      linhas,
    );
  }

  async exportarEstoqueSubcontratadas(proprietarioId?: number): Promise<Buffer> {
    const estoque = await this.dashboardService.estoqueSubcontratadas(proprietarioId);
    const linhas: ValorCelula[][] = [];
    for (const sub of estoque.subcontratadas) {
      for (const mat of sub.materiais) {
        linhas.push([sub.nome, mat.material ?? 'Sem material', mat.quantidade, mat.cacambas.join(', ')]);
      }
    }
    return gerarXlsxEmMemoria(
      'Estoque Subcontratadas',
      ['Subcontratada', 'Material', 'Quantidade', 'Caçambas'],
      linhas,
    );
  }

  async exportarMovimentacoes(filtro: ListarMovimentacoesQuery): Promise<Buffer> {
    const lista = await this.movimentacoesService.listar(filtro);
    const linhas = lista.map((m) => [
      m.dataHora,
      m.tipoOperacao,
      m.cacamba.numero,
      m.localOrigem?.nome ?? '',
      m.localDestino?.nome ?? '',
      m.subcontratada?.nome ?? '',
      m.material?.nome ?? '',
      m.taraKg,
      m.pesoBrutoKg ?? '',
      m.pesoLiquidoKg ?? '',
      m.numeroNf ?? '',
      m.usuario.nome,
      m.observacao ?? '',
    ]);
    return gerarXlsxEmMemoria(
      'Movimentacoes',
      [
        'Data/Hora',
        'Operação',
        'Caçamba',
        'Origem',
        'Destino',
        'Subcontratada',
        'Material',
        'Tara (kg)',
        'Bruto (kg)',
        'Líquido (kg)',
        'NF',
        'Usuário',
        'Observação',
      ],
      linhas,
    );
  }
}
