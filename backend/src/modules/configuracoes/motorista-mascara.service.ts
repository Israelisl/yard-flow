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

/** Campo livre demais para mascarar com segurança: um apelido não cadastrado passaria. */
export const OBSERVACAO_OCULTA = 'Observação oculta para este perfil';

const INICIO_QUE_NAO_E_NOME = new Set(['motorista', 'sem', 'nao']);
const LIGACAO = new Set(['das', 'dos', 'del', 'van', 'von', 'filho', 'neto', 'junior']);
/** Sobrenomes que também são carga: em minúsculas valem pelo material ("carga de ferro"). */
const TAMBEM_MATERIAL = new Set(['ferro', 'prata', 'ouro', 'cobre', 'aluminio', 'chumbo', 'lata', 'pedra', 'madeira']);

/** Nomes completos, cada nome ou sobrenome sozinho e os apelidos, que é como o texto livre costuma citar a pessoa. */
function comPartesEApelidos(
  pseudonimos: ReadonlyMap<string, string>,
  apelidos: ReadonlyMap<string, readonly string[]>,
): Map<string, string> {
  const mapa = new Map(pseudonimos);
  // termo de mais de um motorista: não dá para saber qual é
  const juntar = (termo: string, pseudonimo: string) =>
    mapa.set(termo, (mapa.get(termo) ?? pseudonimo) === pseudonimo ? pseudonimo : 'Motorista');

  for (const [chave, pseudonimo] of pseudonimos) {
    const partes = chave.split(' ');
    if (partes.length === 1 || INICIO_QUE_NAO_E_NOME.has(partes[0])) continue;
    for (const parte of partes) {
      if (/^[a-z]{3,}$/.test(parte) && !LIGACAO.has(parte) && !pseudonimos.has(parte)) juntar(parte, pseudonimo);
    }
  }
  for (const [pseudonimo, lista] of apelidos) {
    for (const apelido of lista) juntar(normalizarChaveMotorista(apelido), pseudonimo);
  }
  return mapa;
}

/**
 * Mascara, em texto livre (justificativa e motivo da auditoria), os nomes reais do mapa chave normalizada → pseudônimo,
 * inclusive nome ou sobrenome sozinho e apelido cadastrado, ignorando acentos e maiúsculas/minúsculas.
 */
export function criarMascaradorDeNomes(
  completos: ReadonlyMap<string, string>,
  apelidos: ReadonlyMap<string, readonly string[]> = new Map(),
) {
  const pseudonimos = comPartesEApelidos(completos, apelidos);
  // nome mais longo primeiro: "Joao Silva" não pode virar "Motorista 001 Silva"
  const nomes = [...pseudonimos.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
  const regex = new RegExp(
    `(?<![a-z0-9])(?:${nomes.map((n) => escaparRegex(n).replaceAll(' ', '\\s+')).join('|')})(?![a-z0-9])`,
    'gi',
  );

  return <T extends string | null | undefined>(texto: T): T | string => {
    if (!texto || nomes.length === 0) return texto;
    const semAcento = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mascarado = semAcento.replace(regex, (nome) =>
      TAMBEM_MATERIAL.has(nome) && !completos.has(nome)
        ? nome
        : (pseudonimos.get(normalizarChaveMotorista(nome)) ?? nome),
    );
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
    originais: T[],
  ): Promise<T[]> {
    if (originais.length === 0) return originais;
    if (!(await this.deveMascarar(usuario))) return originais;
    const registros = originais.map((r) => (r.observacao ? { ...r, observacao: OBSERVACAO_OCULTA } : r));

    // Todos os motoristas da empresa, não só os da página: a justificativa pode citar outro
    const cadastrados = await this.motoristasDosLancamentos(usuario.tenantId);
    const chaves = new Set(
      [...registros, ...cadastrados].map((r) => normalizarChaveMotorista(r.motorista ?? '')).filter(Boolean),
    );
    if (chaves.size === 0) return registros;

    const linhas = await this.resolverPseudonimos(usuario.tenantId, [...chaves]);
    const pseudonimos = new Map(linhas.map((l) => [l.chaveMotorista, formatarPseudonimo(l.codigo)]));
    const apelidos = new Map(linhas.map((l) => [formatarPseudonimo(l.codigo), l.apelidos]));
    const mascarar = criarMascaradorDeNomes(pseudonimos, apelidos);

    return registros.map((item) => ({
      ...item,
      ...(item.motorista?.trim() ? { motorista: pseudonimos.get(normalizarChaveMotorista(item.motorista)) } : {}),
      ...(item.justificativa ? { justificativa: mascarar(item.justificativa) } : {}),
    }));
  }

  /** Para o ADMIN cadastrar os apelidos: inclui quem ainda não apareceu para nenhum AUDITOR. */
  async listarMotoristas(tenantId: string) {
    const lancados = await this.motoristasDosLancamentos(tenantId);
    const chaves = new Set(lancados.map((r) => normalizarChaveMotorista(r.motorista ?? '')).filter(Boolean));
    const linhas = await this.resolverPseudonimos(tenantId, [...chaves]);
    return linhas
      .map((l) => ({
        id: l.id,
        nome: l.chaveMotorista,
        pseudonimo: formatarPseudonimo(l.codigo),
        apelidos: l.apelidos,
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }

  private motoristasDosLancamentos(tenantId: string) {
    return this.db.emTransacao(
      (tx) =>
        tx
          .selectDistinct({ motorista: movimentacoes.motorista })
          .from(movimentacoes)
          .where(isNotNull(movimentacoes.motorista)),
      tenantId,
    );
  }

  private async resolverPseudonimos(tenantId: string, chaves: string[]) {
    const tid = tenantId || obterTenantAtual();
    if (!tid) throw new Error('tenantId obrigatório para resolver pseudônimos.');

    return this.db.emTransacao(async (tx) => {
      // sem a trava, duas leituras simultâneas dariam o mesmo código a motoristas diferentes
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pseudonimos:${tid}`}, 0))`);
      const linhas = await tx.select().from(motoristaPseudonimos);
      const existentes = new Set(linhas.map((l) => l.chaveMotorista));
      let codigo = linhas.reduce((maior, l) => Math.max(maior, l.codigo), 0);

      for (const chaveMotorista of chaves) {
        if (existentes.has(chaveMotorista)) continue;
        codigo += 1;
        const [criada] = await tx
          .insert(motoristaPseudonimos)
          .values({ tenantId: tid, chaveMotorista, codigo })
          .returning();
        linhas.push(criada);
      }

      return linhas;
    }, tid);
  }
}
