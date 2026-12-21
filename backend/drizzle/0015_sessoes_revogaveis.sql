CREATE TABLE "sessoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"usuario_id" integer NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_acesso_em" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogada_em" timestamp with time zone,
	"ip_criacao" varchar(64)
);
--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_tenant_usuario_fk" FOREIGN KEY ("tenant_id","usuario_id") REFERENCES "public"."usuarios"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sessoes_tenant_token_hash_uniq" ON "sessoes" USING btree ("tenant_id","token_hash");--> statement-breakpoint
CREATE INDEX "sessoes_tenant_usuario_idx" ON "sessoes" USING btree ("tenant_id","usuario_id");--> statement-breakpoint
CREATE INDEX "sessoes_expira_em_idx" ON "sessoes" USING btree ("expira_em");--> statement-breakpoint
CREATE INDEX "sessoes_revogada_em_idx" ON "sessoes" USING btree ("revogada_em");--> statement-breakpoint
ALTER TABLE "public"."sessoes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."sessoes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."sessoes"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
