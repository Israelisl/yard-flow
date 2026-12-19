CREATE UNIQUE INDEX "compradoras_chave_nome_idx" ON "compradoras" USING btree (chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "locais_chave_nome_idx" ON "locais" USING btree (chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "materiais_chave_nome_idx" ON "materiais" USING btree (chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "subcontratadas_chave_nome_idx" ON "subcontratadas" USING btree (chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "transportadoras_chave_nome_idx" ON "transportadoras" USING btree (chave_nome("nome"));