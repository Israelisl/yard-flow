import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { configuracoesEmpresa } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { CacambasService } from '../cacambas/cacambas.service';
import { ListarCacambasQuery } from '../cacambas/dto/listar-cacambas.query';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { ListarMovimentacoesQuery } from '../movimentacoes/dto/listar-movimentacoes.query';
import { MovimentacoesService } from '../movimentacoes/movimentacoes.service';
import { gerarXlsxEmMemoria, type ValorCelula } from './xlsx';

@Injectable()
export class RelatoriosService {
  constructor(
    private readonly db: TenantDbService,
    private readonly cacambasService: CacambasService,
    private readonly dashboardService: DashboardService,
    private readonly movimentacoesService: MovimentacoesService,
    private readonly motoristaMascara: MotoristaMascaraService,
  ) {}

  private async obterLimiteLinhas(tenantId: string): Promise<number> {
    const [cfg] = await this.db.emTransacao(
      (tx) => tx.select({ limite: configuracoesEmpresa.limiteLinhasExportacao }).from(configuracoesEmpresa).limit(1),
      tenantId,
    );
    return cfg?.limite ?? 5000;
  }

  private verificarTetoLinhas(quantidade: number, limite: number) {
    if (quantidade > limite) {
      throw new UnprocessableEntityException({
        message: `Exportação excede o limite configurado de ${limite} linhas da empresa. Aplique filtros mais restritos.`,
        codigo: 'LIMITE_LINHAS_EXPORTACAO_EXCEDIDO',
      });
    }
  }

  async exportarCacambas(filtro: ListarCacambasQuery, usuario: UsuarioAutenticado): Promise<Buffer> {
    const [lista, limite] = await Promise.all([
      this.cacambasService.listar(filtro),
      this.obterLimiteLinhas(usuario.tenantId),
    ]);
    this.verificarTetoLinhas(lista.length, limite);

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

  async exportarEstoqueSubcontratadas(usuario: UsuarioAutenticado, proprietarioId?: number): Promise<Buffer> {
    const [estoque, limite] = await Promise.all([
      this.dashboardService.estoqueSubcontratadas(proprietarioId),
      this.obterLimiteLinhas(usuario.tenantId),
    ]);
    const linhas: ValorCelula[][] = [];
    for (const sub of estoque.subcontratadas) {
      for (const mat of sub.materiais) {
        linhas.push([sub.nome, mat.material ?? 'Sem material', mat.quantidade, mat.cacambas.join(', ')]);
      }
    }
    this.verificarTetoLinhas(linhas.length, limite);

    return gerarXlsxEmMemoria(
      'Estoque Subcontratadas',
      ['Subcontratada', 'Material', 'Quantidade', 'Caçambas'],
      linhas,
    );
  }

  async exportarMovimentacoes(filtro: ListarMovimentacoesQuery, usuario: UsuarioAutenticado): Promise<Buffer> {
    const [listaBruta, limite] = await Promise.all([
      this.movimentacoesService.listar(filtro),
      this.obterLimiteLinhas(usuario.tenantId),
    ]);
    this.verificarTetoLinhas(listaBruta.length, limite);

    const lista = await this.motoristaMascara.aplicarEmRegistros(usuario, listaBruta);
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
      m.motorista ?? '',
      m.justificativa ?? '',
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
        'Motorista',
        'Justificativa',
        'Observação',
      ],
      linhas,
    );
  }
}
