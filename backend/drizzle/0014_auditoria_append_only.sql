CREATE TABLE "auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"autor_usuario_id" integer,
	"autor_tipo" varchar(30) NOT NULL,
	"acao" varchar(80) NOT NULL,
	"alvo_tipo" varchar(60) NOT NULL,
	"alvo_id" varchar(120) NOT NULL,
	"estado_anterior" jsonb,
	"estado_novo" jsonb,
	"motivo" text,
	"request_id" varchar(64)
);
--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_tenant_autor_fk" FOREIGN KEY ("tenant_id","autor_usuario_id") REFERENCES "public"."usuarios"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auditoria_tenant_criado_idx" ON "auditoria" USING btree ("tenant_id","criado_em");--> statement-breakpoint
CREATE INDEX "auditoria_tenant_acao_idx" ON "auditoria" USING btree ("tenant_id","acao");--> statement-breakpoint
ALTER TABLE "public"."auditoria" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."auditoria" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."auditoria"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
