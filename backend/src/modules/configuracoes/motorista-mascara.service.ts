import { Injectable } from '@nestjs/common';
import { isNotNull, sql } from 'drizzle-orm';
import { configuracoesEmpresa, motoristaPseudonimos, movimentacoes } from '../../db/schema';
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

const PRIMEIRA_PALAVRA_SEM_NOME = new Set(['motorista', 'sem', 'nao', 'dona']);

/** Nomes completos mais o primeiro nome de cada um, que é como a observação costuma citar a pessoa. */
function comPrimeirosNomes(pseudonimos: ReadonlyMap<string, string>): Map<string, string> {
  const mapa = new Map(pseudonimos);
  for (const [chave, pseudonimo] of pseudonimos) {
    const [primeiro, ...resto] = chave.split(' ');
    if (resto.length === 0 || primeiro.length < 3 || PRIMEIRA_PALAVRA_SEM_NOME.has(primeiro)) continue;
    if (pseudonimos.has(primeiro)) continue;
    // dois motoristas com o mesmo primeiro nome: não dá para saber qual é
    mapa.set(primeiro, mapa.has(primeiro) ? 'Motorista' : pseudonimo);
  }
  return mapa;
}

/**
 * Mascara, em textos livres (justificativa e observacao), os nomes reais do mapa chave normalizada → pseudônimo,
 * inclusive quando só o primeiro nome aparece, ignorando acentos e maiúsculas/minúsculas.
 */
export function criarMascaradorDeNomes(pseudonimosCompletos: ReadonlyMap<string, string>) {
  const pseudonimos = comPrimeirosNomes(pseudonimosCompletos);
  // nome mais longo primeiro: "Joao Silva" não pode virar "Motorista 001 Silva"
  const nomes = [...pseudonimos.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
  const regex = new RegExp(
    `(?<![a-z0-9])(?:${nomes.map((n) => escaparRegex(n).replaceAll(' ', '\\s+')).join('|')})(?![a-z0-9])`,
    'gi',
  );

  return <T extends string | null | undefined>(texto: T): T | string => {
    if (!texto || nomes.length === 0) return texto;
    const semAcento = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mascarado = semAcento.replace(regex, (nome) => pseudonimos.get(normalizarChaveMotorista(nome)) ?? nome);
    return mascarado === semAcento ? texto : mascarado;
  };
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

    // Todos os motoristas da empresa, não só os da página: a observação pode citar outro
    const cadastrados = await this.db.emTransacao(
      (tx) =>
        tx
          .selectDistinct({ motorista: movimentacoes.motorista })
          .from(movimentacoes)
          .where(isNotNull(movimentacoes.motorista)),
      usuario.tenantId,
    );
    const chaves = new Set(
      [...registros, ...cadastrados].map((r) => normalizarChaveMotorista(r.motorista ?? '')).filter(Boolean),
    );
    if (chaves.size === 0) return registros;

    const pseudonimos = await this.resolverPseudonimos(usuario.tenantId, [...chaves]);
    const mascarar = criarMascaradorDeNomes(pseudonimos);

    return registros.map((item) => ({
      ...item,
      ...(item.motorista?.trim() ? { motorista: pseudonimos.get(normalizarChaveMotorista(item.motorista)) } : {}),
      ...(item.justificativa ? { justificativa: mascarar(item.justificativa) } : {}),
      ...(item.observacao ? { observacao: mascarar(item.observacao) } : {}),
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
