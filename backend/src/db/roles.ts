import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

export const ROLE_RUNTIME = 'yard_flow_app';
export const ROLE_MANUTENCAO = 'yard_flow_manutencao';

export const TABELAS_NEGOCIO_DML = [
  'transportadoras',
  'compradoras',
  'materiais',
  'locais',
  'subcontratadas',
  'usuarios',
  'cacambas',
  'movimentacoes',
  'programacoes_coleta',
  'sessoes',
  'configuracoes_empresa',
  'motorista_pseudonimos',
  'integracoes_espelho',
  'fila_espelho_planilha',
  'suporte_registros',
] as const;

/** Únicas tabelas de negócio que o sistema apaga: histórico, usuários e sessões não têm DELETE no runtime. */
export const TABELAS_NEGOCIO_COM_EXCLUSAO: ReadonlyArray<(typeof TABELAS_NEGOCIO_DML)[number]> = [
  'transportadoras',
  'compradoras',
  'materiais',
  'locais',
  'subcontratadas',
  'cacambas',
];

export const TABELAS_NEGOCIO_APPEND_ONLY = ['auditoria'] as const;

export const TABELAS_NEGOCIO_RLS = [...TABELAS_NEGOCIO_DML, ...TABELAS_NEGOCIO_APPEND_ONLY] as const;

export const TABELAS_GLOBAIS_ALLOWLIST = ['empresas', 'tentativas_login', '__drizzle_migrations'] as const;

// etiqueta sorteada: com $$ simples, uma senha contendo "$$" encerraria o bloco e viraria SQL
const ETIQUETA_DO = `$roles_${randomBytes(8).toString('hex')}$`;

function escaparLiteralSql(valor: string): string {
  return `'${valor.replace(/'/g, "''")}'`;
}

/**
 * Cria (de forma idempotente) e aplica privilégios mínimos às roles de runtime e manutenção.
 * Nenhuma das duas é superusuário, dona de tabela nem possui BYPASSRLS.
 */
export async function garantirRolesBanco(
  poolAdmin: Pick<Pool, 'query'>,
  senhaRuntime: string,
  senhaManutencao: string,
) {
  const senhaAppSql = escaparLiteralSql(senhaRuntime);
  const senhaManSql = escaparLiteralSql(senhaManutencao);

  await poolAdmin.query(`
    DO ${ETIQUETA_DO}
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROLE_RUNTIME}') THEN
        EXECUTE 'CREATE ROLE ${ROLE_RUNTIME} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ' || quote_literal(${senhaAppSql});
      ELSE
        EXECUTE 'ALTER ROLE ${ROLE_RUNTIME} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ' || quote_literal(${senhaAppSql});
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROLE_MANUTENCAO}') THEN
        EXECUTE 'CREATE ROLE ${ROLE_MANUTENCAO} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ' || quote_literal(${senhaManSql});
      ELSE
        EXECUTE 'ALTER ROLE ${ROLE_MANUTENCAO} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ' || quote_literal(${senhaManSql});
      END IF;
    END
    ${ETIQUETA_DO};
  `);

  const listaDml = TABELAS_NEGOCIO_DML.map((t) => `"public"."${t}"`).join(', ');
  const listaExclusao = TABELAS_NEGOCIO_COM_EXCLUSAO.map((t) => `"public"."${t}"`).join(', ');
  const listaAppendOnly = TABELAS_NEGOCIO_APPEND_ONLY.map((t) => `"public"."${t}"`).join(', ');

  await poolAdmin.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC, ${ROLE_RUNTIME}, ${ROLE_MANUTENCAO}`);
  await poolAdmin.query(`GRANT USAGE ON SCHEMA public TO ${ROLE_RUNTIME}, ${ROLE_MANUTENCAO}`);
  await poolAdmin.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${ROLE_RUNTIME}, ${ROLE_MANUTENCAO}`);

  // Runtime: escrita nas tabelas de negócio mutáveis (FORCE RLS), somente SELECT/INSERT em auditoria, SELECT em empresas
  await poolAdmin.query(`GRANT SELECT, INSERT, UPDATE ON ${listaDml} TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT DELETE ON ${listaExclusao} TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT SELECT, INSERT ON ${listaAppendOnly} TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "public"."tentativas_login" TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT SELECT ON "public"."empresas" TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${ROLE_RUNTIME}`);

  // Manutenção: somente SELECT e DELETE em sessoes antigas (> 30 dias), sem acesso às demais tabelas nem BYPASSRLS
  await poolAdmin.query(`GRANT SELECT, DELETE ON "public"."sessoes" TO ${ROLE_MANUTENCAO}`);
  await poolAdmin.query(`DROP POLICY IF EXISTS "manutencao_faxina_sessoes_select" ON "public"."sessoes"`);
  await poolAdmin.query(`DROP POLICY IF EXISTS "manutencao_faxina_sessoes_delete" ON "public"."sessoes"`);
  await poolAdmin.query(`
    CREATE POLICY "manutencao_faxina_sessoes_select" ON "public"."sessoes"
      FOR SELECT TO ${ROLE_MANUTENCAO}
      USING (
        ("revogada_em" IS NOT NULL AND "revogada_em" < now() - interval '30 days')
        OR ("expira_em" < now() - interval '30 days')
      )
  `);
  await poolAdmin.query(`
    CREATE POLICY "manutencao_faxina_sessoes_delete" ON "public"."sessoes"
      FOR DELETE TO ${ROLE_MANUTENCAO}
      USING (
        ("revogada_em" IS NOT NULL AND "revogada_em" < now() - interval '30 days')
        OR ("expira_em" < now() - interval '30 days')
      )
  `);
}

export function urlComoRole(urlBase: string, usuario: string, senha: string): string {
  const parsed = new URL(urlBase);
  parsed.username = usuario;
  parsed.password = senha;
  return parsed.toString();
}
