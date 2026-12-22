import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { configuracoesEmpresa, motoristaPseudonimos } from '../../db/schema';
import { obterTenantAtual, TenantDbService } from '../../db/tenant-db.service';
import type { UsuarioAutenticado } from '../auth/auth.types';

export interface RegistroComMotorista {
  motorista?: string | null;
  justificativa?: string | null;
  observacao?: string | null;
}

export function normalizarChaveMotorista(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function formatarPseudonimo(codigo: number): string {
  return `Motorista ${String(codigo).padStart(3, '0')}`;
}

/** Vai no lugar de observação, justificativa e motivo: nenhum filtro reconhece um apelido em texto livre. */
export const TEXTO_OCULTO = 'Texto oculto para este perfil';

/**
 * Helper único no backend para mascaramento de motorista (API, .xlsx e chat):
 * - ADMIN, CONTROLE e LOGISTICA sempre veem o nome real.
 * - AUDITOR vê pseudônimo estável por empresa ("Motorista 001") por padrão,
 *   e não vê textos livres, salvo se o ADMIN tiver habilitado `auditorVerMotoristaReal` (auditado).
 */
@Injectable()
export class MotoristaMascaraService {
  constructor(private readonly db: TenantDbService) {}

  async deveMascarar(usuario: Pick<UsuarioAutenticado, 'perfil' | 'tenantId'>): Promise<boolean> {
    if (usuario.perfil !== 'AUDITOR') return false;
    const [cfg] = await this.db.emTransacao(
      (tx) =>
        tx
          .select({ auditorVerMotoristaReal: configuracoesEmpresa.auditorVerMotoristaReal })
          .from(configuracoesEmpresa)
          .limit(1),
      usuario.tenantId,
    );
    return !(cfg?.auditorVerMotoristaReal ?? false);
  }

  async aplicarEmRegistros<T extends RegistroComMotorista>(
    usuario: Pick<UsuarioAutenticado, 'perfil' | 'tenantId'>,
    registros: T[],
  ): Promise<T[]> {
    if (registros.length === 0) return registros;
    if (!(await this.deveMascarar(usuario))) return registros;

    const chaves = new Set(registros.map((r) => normalizarChaveMotorista(r.motorista ?? '')).filter(Boolean));
    const pseudonimos =
      chaves.size > 0 ? await this.resolverPseudonimos(usuario.tenantId, [...chaves]) : new Map<string, string>();

    return registros.map((item) => ({
      ...item,
      ...(item.motorista?.trim() ? { motorista: pseudonimos.get(normalizarChaveMotorista(item.motorista)) } : {}),
      ...(item.justificativa ? { justificativa: TEXTO_OCULTO } : {}),
      ...(item.observacao ? { observacao: TEXTO_OCULTO } : {}),
    }));
  }

  private async resolverPseudonimos(tenantId: string, chaves: string[]): Promise<Map<string, string>> {
    const tid = tenantId || obterTenantAtual();
    if (!tid) throw new Error('tenantId obrigatório para resolver pseudônimos.');

    return this.db.emTransacao(async (tx) => {
      // sem a trava, duas leituras simultâneas dariam o mesmo código a motoristas diferentes
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pseudonimos:${tid}`}, 0))`);
      const existentes = await tx.select().from(motoristaPseudonimos);
      const mapa = new Map<string, string>();
      let maiorCodigo = 0;

      for (const row of existentes) {
        mapa.set(row.chaveMotorista, formatarPseudonimo(row.codigo));
        if (row.codigo > maiorCodigo) maiorCodigo = row.codigo;
      }

      for (const chave of chaves) {
        if (mapa.has(chave)) continue;
        maiorCodigo += 1;
        await tx.insert(motoristaPseudonimos).values({ tenantId: tid, chaveMotorista: chave, codigo: maiorCodigo });
        mapa.set(chave, formatarPseudonimo(maiorCodigo));
      }

      return mapa;
    }, tid);
  }
}
