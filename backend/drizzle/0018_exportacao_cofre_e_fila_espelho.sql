CREATE TABLE "fila_espelho_planilha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"evento" varchar(60) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(24) DEFAULT 'PENDENTE' NOT NULL,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"ultimo_erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"processado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "integracoes_espelho" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"ativo" boolean DEFAULT false NOT NULL,
	"credenciais_cifradas" text NOT NULL,
	"iv_base64" varchar(32) NOT NULL,
	"auth_tag_base64" varchar(32) NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "configuracoes_empresa" ADD COLUMN "limite_linhas_exportacao" integer DEFAULT 5000 NOT NULL;--> statement-breakpoint
ALTER TABLE "fila_espelho_planilha" ADD CONSTRAINT "fila_espelho_planilha_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integracoes_espelho" ADD CONSTRAINT "integracoes_espelho_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fila_espelho_tenant_status_idx" ON "fila_espelho_planilha" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "fila_espelho_status_criado_idx" ON "fila_espelho_planilha" USING btree ("status","criado_em");--> statement-breakpoint
ALTER TABLE "public"."integracoes_espelho" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."integracoes_espelho" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."integracoes_espelho"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "public"."fila_espelho_planilha" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."fila_espelho_planilha" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."fila_espelho_planilha"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
