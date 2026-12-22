import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { chaveReutilizada, travarChave } from '../../common/idempotencia';
import { obterRequestIdAtual } from '../../common/logging/request-context';
import { suporteRegistros } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import type { AbrirChamadoDto, EnviarFeedbackDto } from './dto/suporte.dto';

@Injectable()
export class SuporteService {
  constructor(
    private readonly db: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async abrirChamado(admin: UsuarioAutenticado, dto: AbrirChamadoDto, chave?: string) {
    return this.db.emTransacao(async (tx) => {
      if (chave) {
        await travarChave(tx, chave);
        const [anterior] = await tx
          .select()
          .from(suporteRegistros)
          .where(eq(suporteRegistros.chaveIdempotencia, chave));
        if (anterior) {
          const mesmoEnvio =
            anterior.autorUsuarioId === admin.id &&
            anterior.assunto === dto.assunto &&
            anterior.mensagem === dto.mensagem;
          if (!mesmoEnvio) throw chaveReutilizada();
          return anterior;
        }
      }
      const [criado] = await tx
        .insert(suporteRegistros)
        .values({
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          tipo: 'SUPORTE',
          prioridade: dto.prioridade ?? 'NORMAL',
          status: 'ABERTO',
          assunto: dto.assunto,
          mensagem: dto.mensagem,
          requestId: obterRequestIdAtual() ?? null,
          chaveIdempotencia: chave ?? null,
        })
        .returning();

      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'SUPORTE_CHAMADO_ABERTO',
          alvoTipo: 'suporte_registros',
          alvoId: criado.id,
          estadoNovo: { prioridade: criado.prioridade, status: criado.status },
        },
        tx,
      );

      return criado;
    }, admin.tenantId);
  }

  async listarChamados() {
    return this.db.emTransacao((tx) =>
      tx
        .select()
        .from(suporteRegistros)
        .where(eq(suporteRegistros.tipo, 'SUPORTE'))
        .orderBy(desc(suporteRegistros.criadoEm))
        .limit(100),
    );
  }

  async enviarFeedback(usuario: UsuarioAutenticado, dto: EnviarFeedbackDto) {
    return this.db.emTransacao(async (tx) => {
      const [criado] = await tx
        .insert(suporteRegistros)
        .values({
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          tipo: 'FEEDBACK',
          prioridade: 'NORMAL',
          status: 'ABERTO',
          assunto: dto.assunto,
          mensagem: dto.mensagem,
          requestId: obterRequestIdAtual() ?? null,
        })
        .returning({ id: suporteRegistros.id, tipo: suporteRegistros.tipo, criadoEm: suporteRegistros.criadoEm });

      await this.auditoria.registrar(
        {
          tenantId: usuario.tenantId,
          autorUsuarioId: usuario.id,
          autorTipo: 'USUARIO',
          acao: 'FEEDBACK_ENVIADO',
          alvoTipo: 'suporte_registros',
          alvoId: criado.id,
        },
        tx,
      );

      return criado;
    }, usuario.tenantId);
  }
}
