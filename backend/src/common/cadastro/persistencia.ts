import { and, ne, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Database } from '../../db/db.module';
import { erroNegocio } from './erro-negocio';
import type { Entidade } from './entidades';

export type Transacao = Parameters<Parameters<Database['transaction']>[0]>[0];

export async function nomeJaUsado(
  tx: Transacao,
  tabela: PgTable,
  coluna: { id: AnyPgColumn; nome: AnyPgColumn },
  nome: string,
  ignorarId?: number,
) {
  const filtro: SQL | undefined = and(
    sql`chave_nome(${coluna.nome}) = chave_nome(${nome})`,
    ignorarId === undefined ? undefined : ne(coluna.id, ignorarId),
  );
  const [achado] = await tx.select({ nome: coluna.nome }).from(tabela).where(filtro).limit(1);
  return achado as { nome: string } | undefined;
}

export const nomeDuplicado = (entidade: Entidade, existente: string) =>
  erroNegocio(
    409,
    'NOME_JA_EXISTE',
    `Já existe ${entidade.feminino ? 'uma' : 'um'} ${entidade.nome} com esse nome: ${existente}.`,
  );

// dois cadastros simultâneos com o mesmo nome: o índice único do banco recusa o segundo
export function ehNomeDuplicadoNoBanco(erro: unknown) {
  const causa = (erro as { cause?: { code?: string; constraint?: string } })?.cause;
  return causa?.code === '23505' && /_(chave_nome_idx|nome_unique)$/.test(causa.constraint ?? '');
}

export function ehNumeroCacambaDuplicado(erro: unknown) {
  const causa = (erro as { cause?: { code?: string; constraint?: string } })?.cause;
  return causa?.code === '23505' && causa.constraint === 'cacambas_tenant_numero_unique';
}

export function ehViolacaoFkNoBanco(erro: unknown) {
  const causa = (erro as { cause?: { code?: string } })?.cause;
  return causa?.code === '23503';
}

export const registroEmUso = (entidade: Entidade) =>
  erroNegocio(
    409,
    'REGISTRO_EM_USO',
    `Não é possível excluir ${entidade.feminino ? 'esta' : 'este'} ${entidade.nome} porque há registros vinculados; desative para preservar o histórico.`,
  );

export const semAlteracaoCadastro = () =>
  erroNegocio(422, 'NENHUM_CAMPO_INFORMADO', 'Informe ao menos um campo para atualizar.');
