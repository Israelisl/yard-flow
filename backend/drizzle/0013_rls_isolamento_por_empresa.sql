-- Ativa RLS + FORCE RLS em todas as tabelas de negócio (fail-closed: sem app.tenant_id retorna 0 linhas)

ALTER TABLE "transportadoras" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transportadoras" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "transportadoras_isolamento_tenant" ON "transportadoras"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "compradoras" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "compradoras" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "compradoras_isolamento_tenant" ON "compradoras"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "materiais" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "materiais" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "materiais_isolamento_tenant" ON "materiais"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "locais" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "locais" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "locais_isolamento_tenant" ON "locais"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "subcontratadas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subcontratadas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "subcontratadas_isolamento_tenant" ON "subcontratadas"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "usuarios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usuarios" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "usuarios_isolamento_tenant" ON "usuarios"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "cacambas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cacambas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cacambas_isolamento_tenant" ON "cacambas"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "movimentacoes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "movimentacoes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "movimentacoes_isolamento_tenant" ON "movimentacoes"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "programacoes_coleta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "programacoes_coleta_isolamento_tenant" ON "programacoes_coleta"
  AS PERMISSIVE FOR ALL
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
