CREATE TYPE "public"."status_programacao" AS ENUM('AGENDADA', 'CONCLUIDA', 'CANCELADA');--> statement-breakpoint
CREATE TABLE "programacoes_coleta" (
	"id" serial PRIMARY KEY NOT NULL,
	"data_prevista" date NOT NULL,
	"cacamba_id" integer NOT NULL,
	"compradora_id" integer NOT NULL,
	"status" "status_programacao" DEFAULT 'AGENDADA' NOT NULL,
	"observacao" text,
	"criado_por_id" integer NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluida_por_movimentacao_id" uuid,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_coleta_cacamba_id_cacambas_id_fk" FOREIGN KEY ("cacamba_id") REFERENCES "public"."cacambas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_coleta_compradora_id_compradoras_id_fk" FOREIGN KEY ("compradora_id") REFERENCES "public"."compradoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_coleta_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_coleta_concluida_por_movimentacao_id_movimentacoes_id_fk" FOREIGN KEY ("concluida_por_movimentacao_id") REFERENCES "public"."movimentacoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "programacoes_cacamba_ativa_uniq" ON "programacoes_coleta" USING btree ("cacamba_id") WHERE "programacoes_coleta"."status" = 'AGENDADA';--> statement-breakpoint
CREATE INDEX "programacoes_data_status_idx" ON "programacoes_coleta" USING btree ("data_prevista","status");