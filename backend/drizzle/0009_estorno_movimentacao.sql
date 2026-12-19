ALTER TYPE "public"."tipo_operacao" ADD VALUE 'ESTORNO';--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "estorna_movimentacao_id" uuid;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "estado_anterior_cacamba" jsonb;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_estorna_movimentacao_id_movimentacoes_id_fk" FOREIGN KEY ("estorna_movimentacao_id") REFERENCES "public"."movimentacoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mov_estorna_movimentacao_unico_idx" ON "movimentacoes" USING btree ("estorna_movimentacao_id");