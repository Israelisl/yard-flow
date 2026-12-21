CREATE TABLE "suporte_registros" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"autor_usuario_id" integer NOT NULL,
	"tipo" varchar(20) NOT NULL,
	"prioridade" varchar(20) DEFAULT 'NORMAL' NOT NULL,
	"status" varchar(20) DEFAULT 'ABERTO' NOT NULL,
	"assunto" varchar(120) NOT NULL,
	"mensagem" text NOT NULL,
	"request_id" varchar(64),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "suporte_registros" ADD CONSTRAINT "suporte_registros_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suporte_registros" ADD CONSTRAINT "suporte_registros_tenant_autor_fk" FOREIGN KEY ("tenant_id","autor_usuario_id") REFERENCES "public"."usuarios"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "suporte_registros_tenant_tipo_idx" ON "suporte_registros" USING btree ("tenant_id","tipo","criado_em");--> statement-breakpoint
ALTER TABLE "public"."suporte_registros" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."suporte_registros" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "isolamento_empresa" ON "public"."suporte_registros"
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
