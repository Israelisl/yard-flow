CREATE TABLE "configuracoes_empresa" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"rotulos_perfis" jsonb DEFAULT '{"ADMIN":"Administrador","CONTROLE":"Controle","LOGISTICA":"Logística","AUDITOR":"Auditor"}'::jsonb NOT NULL,
	"auditor_ver_motorista_real" boolean DEFAULT false NOT NULL,
	"nome_recipiente" varchar(60) DEFAULT 'Caçamba' NOT NULL,
	"prefixos_cacamba" jsonb DEFAULT '["R","P"]'::jsonb NOT NULL,
	"tolerancia_peso_percent" numeric(5, 2) DEFAULT '4.00' NOT NULL,
	"comparacao_peso_ativa" boolean DEFAULT true NOT NULL,
	"dias_cacamba_parada" integer DEFAULT 15 NOT NULL,
	"teto_dias_parada" integer DEFAULT 90 NOT NULL,
	"limite_locais" integer DEFAULT 50 NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "motorista_pseudonimos" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"chave_motorista" varchar(120) NOT NULL,
	"codigo" integer NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "tipo_servico_nf" varchar(30);--> statement-breakpoint
ALTER TABLE "subcontratadas" ADD COLUMN "tipo_parceiro" varchar(40) DEFAULT 'SUBCONTRATADA' NOT NULL;--> statement-breakpoint
ALTER TABLE "configuracoes_empresa" ADD CONSTRAINT "configuracoes_empresa_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motorista_pseudonimos" ADD CONSTRAINT "motorista_pseudonimos_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "motorista_pseudonimos_tenant_chave_uniq" ON "motorista_pseudonimos" USING btree ("tenant_id","chave_motorista");--> statement-breakpoint
CREATE UNIQUE INDEX "motorista_pseudonimos_tenant_codigo_uniq" ON "motorista_pseudonimos" USING btree ("tenant_id","codigo");--> statement-breakpoint
ALTER TABLE "public"."configuracoes_empresa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."configuracoes_empresa" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."configuracoes_empresa"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "public"."motorista_pseudonimos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."motorista_pseudonimos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."motorista_pseudonimos"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
