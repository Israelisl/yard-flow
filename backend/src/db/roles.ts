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
] as const;

export const TABELAS_NEGOCIO_APPEND_ONLY = ['auditoria'] as const;

export const TABELAS_NEGOCIO_RLS = [...TABELAS_NEGOCIO_DML, ...TABELAS_NEGOCIO_APPEND_ONLY] as const;

export const TABELAS_GLOBAIS_ALLOWLIST = ['empresas', 'tentativas_login', '__drizzle_migrations'] as const;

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
    DO $$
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
    $$;
  `);

  const listaDml = TABELAS_NEGOCIO_DML.map((t) => `"public"."${t}"`).join(', ');
  const listaAppendOnly = TABELAS_NEGOCIO_APPEND_ONLY.map((t) => `"public"."${t}"`).join(', ');

  await poolAdmin.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC, ${ROLE_RUNTIME}, ${ROLE_MANUTENCAO}`);
  await poolAdmin.query(`GRANT USAGE ON SCHEMA public TO ${ROLE_RUNTIME}, ${ROLE_MANUTENCAO}`);
  await poolAdmin.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${ROLE_RUNTIME}, ${ROLE_MANUTENCAO}`);

  // Runtime: DML nas tabelas de negócio mutáveis (FORCE RLS), somente SELECT/INSERT em auditoria, SELECT em empresas
  await poolAdmin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${listaDml} TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT SELECT, INSERT ON ${listaAppendOnly} TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "public"."tentativas_login" TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT SELECT ON "public"."empresas" TO ${ROLE_RUNTIME}`);
  await poolAdmin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${ROLE_RUNTIME}`);
}

export function urlComoRole(urlBase: string, usuario: string, senha: string): string {
  const parsed = new URL(urlBase);
  parsed.username = usuario;
  parsed.password = senha;
  return parsed.toString();
}
