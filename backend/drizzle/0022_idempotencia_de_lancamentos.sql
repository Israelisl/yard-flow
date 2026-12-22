ALTER TABLE "movimentacoes" ADD COLUMN "chave_idempotencia" varchar(64);--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "envio_idempotente" jsonb;--> statement-breakpoint
ALTER TABLE "suporte_registros" ADD COLUMN "chave_idempotencia" varchar(64);--> statement-breakpoint
CREATE UNIQUE INDEX "mov_chave_idempotencia_unico_idx" ON "movimentacoes" USING btree ("tenant_id","chave_idempotencia");--> statement-breakpoint
CREATE UNIQUE INDEX "suporte_chave_idempotencia_unico_idx" ON "suporte_registros" USING btree ("tenant_id","chave_idempotencia");