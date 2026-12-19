ALTER TYPE "public"."tipo_operacao" ADD VALUE 'MOVIMENTACAO_INTERNA';--> statement-breakpoint
ALTER TYPE "public"."tipo_operacao" ADD VALUE 'CORRECAO_NF';--> statement-breakpoint
ALTER TABLE "cacambas" ADD COLUMN "bloqueada" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "peso_nf_kg" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "divergencia_percentual" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "justificativa" text;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "grupo_troca_id" uuid;--> statement-breakpoint
CREATE INDEX "mov_grupo_troca_idx" ON "movimentacoes" USING btree ("grupo_troca_id");--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "bloqueada_so_se_cheia" CHECK (NOT "cacambas"."bloqueada" OR "cacambas"."status_carga" = 'CHEIA_P_VENDA');--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "peso_nf_positivo" CHECK ("movimentacoes"."peso_nf_kg" IS NULL OR "movimentacoes"."peso_nf_kg" > 0);--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "divergencia_exige_peso_nf" CHECK ("movimentacoes"."divergencia_percentual" IS NULL OR "movimentacoes"."peso_nf_kg" IS NOT NULL);