import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq, sql } from 'drizzle-orm';
import { empresas, filaEspelhoPlanilha, integracoesEspelho } from '../../../db/schema';
import { TenantDbService } from '../../../db/tenant-db.service';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import type { UsuarioAutenticado } from '../../auth/auth.types';
import { cifrarSegredoEmpresa, decifrarSegredoEmpresa } from './cofre-cripto';
import { validarUrlAppsScript } from './sheets-url';

export interface CredenciaisEspelho {
  webhookUrl: string;
  segredo: string;
}

export type ExecutorEnvioEspelho = (
  credenciais: CredenciaisEspelho,
  item: { id: string; tenantId: string; evento: string; payload: Record<string, unknown> },
) => Promise<void>;

@Injectable()
export class EspelhoFilaService {
  constructor(
    private readonly db: TenantDbService,
    private readonly auditoria: AuditoriaService,
    private readonly config: ConfigService,
  ) {}

  private obterChavesCofre(): { versaoAtual: number; chaves: Record<number, string> } {
    const chaveV1 = this.config.get<string>('COFRE_CHAVE_V1')?.trim();
    if (!chaveV1) {
      throw new Error('COFRE_CHAVE_V1 não configurada no ambiente.');
    }
    return { versaoAtual: 1, chaves: { 1: chaveV1 } };
  }

  async configurarIntegracao(
    admin: UsuarioAutenticado,
    entrada: { webhookUrl: string; segredo: string; ativo: boolean },
  ) {
    let urlValidada: string;
    try {
      urlValidada = validarUrlAppsScript(entrada.webhookUrl).toString();
    } catch {
      throw new BadRequestException('URL de webhook do Google Sheets inválida ou não permitida.');
    }

    const { versaoAtual, chaves } = this.obterChavesCofre();
    const envelope = cifrarSegredoEmpresa(
      JSON.stringify({ webhookUrl: urlValidada, segredo: entrada.segredo }),
      admin.tenantId,
      chaves[versaoAtual],
      versaoAtual,
    );

    await this.db.emTransacao(async (tx) => {
      await tx
        .insert(integracoesEspelho)
        .values({
          tenantId: admin.tenantId,
          ativo: entrada.ativo,
          credenciaisCifradas: envelope.credenciaisCifradas,
          ivBase64: envelope.ivBase64,
          authTagBase64: envelope.authTagBase64,
          keyVersion: envelope.keyVersion,
        })
        .onConflictDoUpdate({
          target: integracoesEspelho.tenantId,
          set: {
            ativo: entrada.ativo,
            credenciaisCifradas: envelope.credenciaisCifradas,
            ivBase64: envelope.ivBase64,
            authTagBase64: envelope.authTagBase64,
            keyVersion: envelope.keyVersion,
            atualizadoEm: new Date(),
          },
        });

      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'INTEGRACAO_ESPELHO_CONFIGURADA',
          alvoTipo: 'integracoes_espelho',
          alvoId: admin.tenantId,
          estadoNovo: { ativo: entrada.ativo, keyVersion: envelope.keyVersion },
        },
        tx,
      );
    }, admin.tenantId);

    // Nunca devolve webhookUrl nem segredo em claro na resposta da API
    return { ativo: entrada.ativo, keyVersion: envelope.keyVersion, configurado: true };
  }

  async enfileirar(tenantId: string, evento: string, payload: Record<string, unknown>) {
    return this.db.emTransacao(async (tx) => {
      const [item] = await tx
        .insert(filaEspelhoPlanilha)
        .values({ tenantId, evento, payload, status: 'PENDENTE' })
        .returning({ id: filaEspelhoPlanilha.id, status: filaEspelhoPlanilha.status });
      return item;
    }, tenantId);
  }

  /**
   * Consome 1 item pendente da empresa usando FOR UPDATE SKIP LOCKED.
   * Valida o tenant contra o registro persistido e interrompe o envio se a empresa estiver suspensa (D18).
   */
  async consumirProximoDaEmpresa(tenantId: string, executorEnvio: ExecutorEnvioEspelho) {
    const [empresa] = await this.db.semContextoGlobal((g) =>
      g.select({ id: empresas.id, estado: empresas.estado }).from(empresas).where(eq(empresas.id, tenantId)).limit(1),
    );
    const empresaAtiva = empresa?.estado === 'ATIVA';

    return this.db.emTransacao(async (tx) => {
      const res = await tx.execute<{
        id: string;
        tenant_id: string;
        evento: string;
        payload: Record<string, unknown>;
        tentativas: number;
      }>(sql`
        SELECT id, tenant_id, evento, payload, tentativas
        FROM "public"."fila_espelho_planilha"
        WHERE status = 'PENDENTE'
        ORDER BY criado_em ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `);

      const item = res.rows[0];
      if (!item) return { status: 'VAZIA' as const };

      if (item.tenant_id !== tenantId) {
        throw new Error('Divergência de tenant_id no item da fila de espelho.');
      }

      if (!empresaAtiva) {
        await tx
          .update(filaEspelhoPlanilha)
          .set({ status: 'PAUSADO_SUSPENSAO', processadoEm: new Date() })
          .where(eq(filaEspelhoPlanilha.id, item.id));

        await this.auditoria.registrar(
          {
            tenantId,
            autorTipo: 'SISTEMA',
            acao: 'ESPELHO_PAUSADO_SUSPENSAO',
            alvoTipo: 'fila_espelho_planilha',
            alvoId: item.id,
          },
          tx,
        );
        return { status: 'PAUSADO_SUSPENSAO' as const, itemId: item.id };
      }

      const [cfg] = await tx.select().from(integracoesEspelho).limit(1);
      if (!cfg || !cfg.ativo) {
        return { status: 'INTEGRACAO_INATIVA' as const, itemId: item.id };
      }

      const { chaves } = this.obterChavesCofre();
      const credenciais = JSON.parse(
        decifrarSegredoEmpresa(
          {
            credenciaisCifradas: cfg.credenciaisCifradas,
            ivBase64: cfg.ivBase64,
            authTagBase64: cfg.authTagBase64,
            keyVersion: cfg.keyVersion,
          },
          tenantId,
          chaves,
        ),
      ) as CredenciaisEspelho;

      await executorEnvio(credenciais, {
        id: item.id,
        tenantId: item.tenant_id,
        evento: item.evento,
        payload: item.payload,
      });

      await tx
        .update(filaEspelhoPlanilha)
        .set({ status: 'CONCLUIDO', tentativas: item.tentativas + 1, processadoEm: new Date() })
        .where(eq(filaEspelhoPlanilha.id, item.id));

      return { status: 'CONCLUIDO' as const, itemId: item.id };
    }, tenantId);
  }
}
