-- Usuário da aplicação com privilégio mínimo (sem superusuário, sem DDL/DROP).
-- As migrações devem rodar com o usuário dono do schema; a API usa yard_flow_app.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'yard_flow_app') THEN
    CREATE ROLE yard_flow_app LOGIN PASSWORD 'yard_flow_app_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE yard_flow TO yard_flow_app;
GRANT USAGE ON SCHEMA public TO yard_flow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO yard_flow_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO yard_flow_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO yard_flow_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO yard_flow_app;
