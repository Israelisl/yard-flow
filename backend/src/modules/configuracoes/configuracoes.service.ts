import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { configuracoesEmpresa, motoristaPseudonimos, ROTULOS_PERFIS_PADRAO, type RotulosPerfis } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { exigirReautenticacaoRecente } from '../auth/auth.service';
import type { PerfilUsuario, UsuarioAutenticado } from '../auth/auth.types';
import type { AlterarComparacaoPesoDto, AtualizarConfiguracoesDto } from './dto/atualizar-configuracoes.dto';

export const PERMISSOES_POR_PERFIL: Record<PerfilUsuario, string[]> = {
  ADMIN: [
    'Gerenciar usuários (não-admin), configurações e rótulos de perfis',
    'Registrar movimentações, estornar, corrigir NF e liberar caçambas bloqueadas',
    'Exportar relatórios, gerenciar programações e visualizar nomes reais de motoristas',
  ],
  CONTROLE: [
    'Registrar movimentações do dia e preencher NF pendente',
    'Estornar movimentações, corrigir NF e liberar caçamba bloqueada por divergência',
    'Exportar relatórios, gerenciar programações e visualizar nomes reais de motoristas',
  ],
  LOGISTICA: [
    'Registrar movimentações do dia e preencher NF pendente',
    'Consultar painel, caçambas, programações e visualizar nomes reais de motoristas',
  ],
  AUDITOR: [
    'Acesso somente leitura a painel, caçambas, movimentações, programações e relatórios',
    'Visualiza pseudônimo estável de motorista por padrão (liberação do nome real depende do ADMIN)',
  ],
};

@Injectable()
export class ConfiguracoesService {
  constructor(
    private readonly db: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async obter(tenantId: string) {
    const cfg = await this.garantirLinha(tenantId);
    return {
      ...cfg,
      toleranciaPesoPercent: Number(cfg.toleranciaPesoPercent),
      permissoesPorPerfil: PERMISSOES_POR_PERFIL,
    };
  }

  async atualizar(admin: UsuarioAutenticado, dto: AtualizarConfiguracoesDto) {
    await this.garantirLinha(admin.tenantId);

    const atualizado = await this.db.emTransacao(async (tx) => {
      // lê com trava: sem ela, dois admins salvando juntos desfazem a mudança um do outro
      const [atual] = await tx
        .select()
        .from(configuracoesEmpresa)
        .where(eq(configuracoesEmpresa.tenantId, admin.tenantId))
        .for('update');

      if (dto.diasCacambaParada !== undefined && dto.diasCacambaParada > atual.tetoDiasParada) {
        throw new UnprocessableEntityException({
          message: `Dias de caçamba parada não pode ultrapassar o teto configurado (${atual.tetoDiasParada}).`,
          codigo: 'DIAS_PARADA_ACIMA_TETO',
        });
      }

      const novosRotulos: RotulosPerfis = dto.rotulosPerfis
        ? {
            ADMIN: dto.rotulosPerfis.ADMIN?.trim() || atual.rotulosPerfis.ADMIN,
            CONTROLE: dto.rotulosPerfis.CONTROLE?.trim() || atual.rotulosPerfis.CONTROLE,
            LOGISTICA: dto.rotulosPerfis.LOGISTICA?.trim() || atual.rotulosPerfis.LOGISTICA,
            AUDITOR: dto.rotulosPerfis.AUDITOR?.trim() || atual.rotulosPerfis.AUDITOR,
          }
        : atual.rotulosPerfis;

      const [linha] = await tx
        .update(configuracoesEmpresa)
        .set({
          rotulosPerfis: novosRotulos,
          auditorVerMotoristaReal: dto.auditorVerMotoristaReal ?? atual.auditorVerMotoristaReal,
          painelPatioInternoAtivo: dto.painelPatioInternoAtivo ?? atual.painelPatioInternoAtivo,
          nomeRecipiente: dto.nomeRecipiente?.trim() ?? atual.nomeRecipiente,
          prefixosCacamba: dto.prefixosCacamba ?? atual.prefixosCacamba,
          toleranciaPesoPercent:
            dto.toleranciaPesoPercent !== undefined
              ? dto.toleranciaPesoPercent.toFixed(2)
              : atual.toleranciaPesoPercent,
          diasCacambaParada: dto.diasCacambaParada ?? atual.diasCacambaParada,
          atualizadoEm: new Date(),
        })
        .where(eq(configuracoesEmpresa.tenantId, admin.tenantId))
        .returning();

      if (dto.auditorVerMotoristaReal !== undefined && dto.auditorVerMotoristaReal !== atual.auditorVerMotoristaReal) {
        await this.auditoria.registrar(
          {
            tenantId: admin.tenantId,
            autorUsuarioId: admin.id,
            autorTipo: 'USUARIO',
            acao: 'AUDITOR_MOTORISTA_REAL_ALTERADO',
            alvoTipo: 'configuracoes_empresa',
            alvoId: admin.tenantId,
            estadoAnterior: { auditorVerMotoristaReal: atual.auditorVerMotoristaReal },
            estadoNovo: { auditorVerMotoristaReal: dto.auditorVerMotoristaReal },
          },
          tx,
        );
      }

      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'CONFIGURACAO_ATUALIZADA',
          alvoTipo: 'configuracoes_empresa',
          alvoId: admin.tenantId,
          estadoAnterior: {
            nomeRecipiente: atual.nomeRecipiente,
            toleranciaPesoPercent: atual.toleranciaPesoPercent,
            diasCacambaParada: atual.diasCacambaParada,
            painelPatioInternoAtivo: atual.painelPatioInternoAtivo,
          },
          estadoNovo: {
            nomeRecipiente: linha.nomeRecipiente,
            toleranciaPesoPercent: linha.toleranciaPesoPercent,
            diasCacambaParada: linha.diasCacambaParada,
            painelPatioInternoAtivo: linha.painelPatioInternoAtivo,
          },
        },
        tx,
      );

      return linha;
    }, admin.tenantId);

    return {
      ...atualizado,
      toleranciaPesoPercent: Number(atualizado.toleranciaPesoPercent),
      permissoesPorPerfil: PERMISSOES_POR_PERFIL,
    };
  }

  /**
   * Liga ou desliga a comparação de peso na empresa.
   * Exige reautenticação recente (D7) e registra auditoria (M5).
   * Desligar NÃO desbloqueia caçambas já bloqueadas (D16).
   */
  async alterarComparacaoPeso(admin: UsuarioAutenticado, dto: AlterarComparacaoPesoDto) {
    exigirReautenticacaoRecente(admin);
    const atual = await this.garantirLinha(admin.tenantId);

    const atualizado = await this.db.emTransacao(async (tx) => {
      const [linha] = await tx
        .update(configuracoesEmpresa)
        .set({ comparacaoPesoAtiva: dto.ativa, atualizadoEm: new Date() })
        .where(eq(configuracoesEmpresa.tenantId, admin.tenantId))
        .returning();

      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'COMPARACAO_PESO_ALTERADA',
          alvoTipo: 'configuracoes_empresa',
          alvoId: admin.tenantId,
          estadoAnterior: { comparacaoPesoAtiva: atual.comparacaoPesoAtiva },
          estadoNovo: { comparacaoPesoAtiva: dto.ativa },
          motivo: dto.motivo.trim(),
        },
        tx,
      );

      return linha;
    }, admin.tenantId);

    return {
      comparacaoPesoAtiva: atualizado.comparacaoPesoAtiva,
      atualizadoEm: atualizado.atualizadoEm,
    };
  }

  async definirApelidos(admin: UsuarioAutenticado, id: number, apelidos: string[]) {
    return this.db.emTransacao(async (tx) => {
      const [linha] = await tx
        .update(motoristaPseudonimos)
        .set({ apelidos: [...new Set(apelidos)] })
        .where(eq(motoristaPseudonimos.id, id))
        .returning({ id: motoristaPseudonimos.id, apelidos: motoristaPseudonimos.apelidos });
      if (!linha) throw new NotFoundException('Motorista não encontrado.');
      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'MOTORISTA_APELIDOS_ALTERADOS',
          alvoTipo: 'motorista_pseudonimos',
          alvoId: String(id),
          // o AUDITOR lê esta trilha: os apelidos não podem aparecer nela
          estadoNovo: { quantidade: linha.apelidos.length },
        },
        tx,
      );
      return linha;
    }, admin.tenantId);
  }

  private async garantirLinha(tenantId: string) {
    return this.db.emTransacao(async (tx) => {
      const [existente] = await tx.select().from(configuracoesEmpresa).limit(1);
      if (existente) return existente;

      const [criada] = await tx
        .insert(configuracoesEmpresa)
        .values({ tenantId, rotulosPerfis: ROTULOS_PERFIS_PADRAO })
        .onConflictDoNothing()
        .returning();

      if (criada) return criada;
      const [recarregada] = await tx.select().from(configuracoesEmpresa).limit(1);
      return recarregada;
    }, tenantId);
  }
}
