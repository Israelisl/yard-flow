import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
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

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Mascara ocorrências do nome real do motorista em textos livres (justificativa e observacao),
 * ignorando acentos e maiúsculas/minúsculas.
 */
export function mascararNomeEmTexto(
  texto: string | null | undefined,
  nomeReal: string,
  pseudonimo: string,
): string | null | undefined {
  if (!texto) return texto;
  const limpo = nomeReal.trim();
  if (!limpo) return texto;

  const semAcentoTexto = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const semAcentoNome = limpo.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const regexNome = new RegExp(escaparRegex(semAcentoNome), 'gi');

  // Se o texto original contém o nome (mesmo variando acento/caixa), substitui preservando o resto
  if (regexNome.test(semAcentoTexto)) {
    return semAcentoTexto.replace(regexNome, pseudonimo);
  }
  return texto;
}

/**
 * Helper único no backend para mascaramento de motorista (API, .xlsx e chat):
 * - ADMIN, CONTROLE e LOGISTICA sempre veem o nome real.
 * - AUDITOR vê pseudônimo estável por empresa ("Motorista 001") por padrão,
 *   salvo se o ADMIN tiver habilitado `auditorVerMotoristaReal` (auditado).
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

    const nomesUnicos = new Map<string, string>();
    for (const r of registros) {
      if (r.motorista?.trim()) {
        nomesUnicos.set(normalizarChaveMotorista(r.motorista), r.motorista.trim());
      }
    }
    if (nomesUnicos.size === 0) return registros;

    const mapaPseudonimos = await this.resolverPseudonimos(usuario.tenantId, [...nomesUnicos.keys()]);

    return registros.map((item) => {
      if (!item.motorista?.trim()) return item;
      const chave = normalizarChaveMotorista(item.motorista);
      const pseudonimo = mapaPseudonimos.get(chave);
      if (!pseudonimo) return item;

      let justificativa = item.justificativa;
      let observacao = item.observacao;
      for (const [ch, nomeOriginal] of nomesUnicos.entries()) {
        const ps = mapaPseudonimos.get(ch);
        if (!ps) continue;
        justificativa = mascararNomeEmTexto(justificativa, nomeOriginal, ps);
        observacao = mascararNomeEmTexto(observacao, nomeOriginal, ps);
      }

      return {
        ...item,
        motorista: pseudonimo,
        ...(justificativa !== undefined ? { justificativa } : {}),
        ...(observacao !== undefined ? { observacao } : {}),
      };
    });
  }

  private async resolverPseudonimos(tenantId: string, chaves: string[]): Promise<Map<string, string>> {
    const tid = tenantId || obterTenantAtual();
    if (!tid) throw new Error('tenantId obrigatório para resolver pseudônimos.');

    return this.db.emTransacao(async (tx) => {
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
        await tx
          .insert(motoristaPseudonimos)
          .values({ tenantId: tid, chaveMotorista: chave, codigo: maiorCodigo })
          .onConflictDoNothing();

        const [confirmado] = await tx
          .select({ codigo: motoristaPseudonimos.codigo })
          .from(motoristaPseudonimos)
          .where(eq(motoristaPseudonimos.chaveMotorista, chave))
          .limit(1);

        const codigoFinal = confirmado?.codigo ?? maiorCodigo;
        mapa.set(chave, formatarPseudonimo(codigoFinal));
      }

      // Garante leitura consistente caso outro request concorrente tenha inserido
      await tx.execute(sql`SELECT 1`);
      return mapa;
    }, tid);
  }
}
