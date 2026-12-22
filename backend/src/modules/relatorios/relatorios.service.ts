import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { erroNegocio } from '../../common/cadastro/erro-negocio';
import { configuracoesEmpresa } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { CacambasService } from '../cacambas/cacambas.service';
import { ListarCacambasQuery } from '../cacambas/dto/listar-cacambas.query';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { DashboardService } from '../dashboard/dashboard.service';
import type { ExportarMovimentacoesQuery } from '../movimentacoes/dto/listar-movimentacoes.query';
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
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Saída de dados em massa deixa rastro: sem o registro, a planilha não é entregue. */
  private async auditarExportacao(usuario: UsuarioAutenticado, relatorio: string, filtros: object, linhas: number) {
    await this.auditoria.registrar({
      tenantId: usuario.tenantId,
      autorUsuarioId: usuario.id,
      autorTipo: 'USUARIO',
      acao: 'RELATORIO_EXPORTADO',
      alvoTipo: 'relatorios',
      alvoId: relatorio,
      estadoNovo: { linhas, filtros },
    });
  }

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
    const limite = await this.obterLimiteLinhas(usuario.tenantId);
    // uma linha a mais revela o excesso: sem ela a planilha sairia cortada sem aviso
    const lista = await this.cacambasService.listar(filtro, limite + 1);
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
      Number(c.taraPadraoKg),
    ]);
    await this.auditarExportacao(usuario, 'cacambas', filtro, linhas.length);
    return gerarXlsxEmMemoria(
      'Cacambas',
      ['Número', 'Tipo', 'Perfil', 'Situação', 'Bloqueada', 'Local', 'Subcontratada', 'Material', 'Tara (kg)'],
      linhas,
      limite,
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

    await this.auditarExportacao(usuario, 'estoque-subcontratadas', { proprietarioId }, linhas.length);
    return gerarXlsxEmMemoria(
      'Estoque Subcontratadas',
      ['Subcontratada', 'Material', 'Quantidade', 'Caçambas'],
      linhas,
      limite,
    );
  }

  async exportarMovimentacoes(filtro: ExportarMovimentacoesQuery, usuario: UsuarioAutenticado): Promise<Buffer> {
    if (filtro.de > filtro.ate) {
      throw erroNegocio(422, 'PERIODO_INVALIDO', 'A data inicial não pode ser posterior à data final.');
    }
    const limite = await this.obterLimiteLinhas(usuario.tenantId);
    const listaBruta = await this.movimentacoesService.listar({ ...filtro, limite: limite + 1 });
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
      Number(m.taraKg),
      m.pesoBrutoKg === null ? null : Number(m.pesoBrutoKg),
      m.pesoLiquidoKg === null ? null : Number(m.pesoLiquidoKg),
      m.numeroNf ?? '',
      m.usuario.nome,
      m.motorista ?? '',
      m.justificativa ?? '',
      m.observacao ?? '',
    ]);
    await this.auditarExportacao(usuario, 'movimentacoes', filtro, linhas.length);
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
      limite,
    );
  }
}
