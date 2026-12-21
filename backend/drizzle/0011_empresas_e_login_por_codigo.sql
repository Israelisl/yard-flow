CREATE TYPE "public"."estado_empresa" AS ENUM('ATIVA', 'SUSPENSA', 'EM_EXCLUSAO', 'ENCERRADA');--> statement-breakpoint
CREATE TABLE "empresas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" varchar(50) NOT NULL,
	"nome" varchar(120) NOT NULL,
	"estado" "estado_empresa" DEFAULT 'ATIVA' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "empresas_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "tentativas_login" (
	"chave_conta" varchar(64) PRIMARY KEY NOT NULL,
	"falhas" integer DEFAULT 0 NOT NULL,
	"bloqueado_ate" timestamp with time zone,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "empresas" ("id", "codigo", "nome", "estado")
VALUES ('00000000-0000-4000-8000-000000000000', 'demo', 'Empresa Demo', 'ATIVA')
ON CONFLICT ("codigo") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_email_unique";--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
UPDATE "usuarios" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_tenant_email_idx" ON "usuarios" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "usuarios_tenant_idx" ON "usuarios" USING btree ("tenant_id");