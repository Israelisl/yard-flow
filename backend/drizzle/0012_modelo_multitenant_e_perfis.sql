ALTER TABLE "cacambas" DROP CONSTRAINT "cacambas_numero_unique";--> statement-breakpoint
ALTER TABLE "compradoras" DROP CONSTRAINT "compradoras_nome_unique";--> statement-breakpoint
ALTER TABLE "locais" DROP CONSTRAINT "locais_nome_unique";--> statement-breakpoint
ALTER TABLE "materiais" DROP CONSTRAINT "materiais_nome_unique";--> statement-breakpoint
ALTER TABLE "subcontratadas" DROP CONSTRAINT "subcontratadas_nome_unique";--> statement-breakpoint
ALTER TABLE "transportadoras" DROP CONSTRAINT "transportadoras_nome_unique";--> statement-breakpoint
ALTER TABLE "cacambas" DROP CONSTRAINT "cacambas_proprietario_id_transportadoras_id_fk";
--> statement-breakpoint
ALTER TABLE "cacambas" DROP CONSTRAINT "cacambas_local_id_locais_id_fk";
--> statement-breakpoint
ALTER TABLE "cacambas" DROP CONSTRAINT "cacambas_subcontratada_id_subcontratadas_id_fk";
--> statement-breakpoint
ALTER TABLE "cacambas" DROP CONSTRAINT "cacambas_material_atual_id_materiais_id_fk";
--> statement-breakpoint
ALTER TABLE "cacambas" DROP CONSTRAINT "cacambas_material_padrao_id_materiais_id_fk";
--> statement-breakpoint
ALTER TABLE "compradoras" DROP CONSTRAINT "compradoras_transportadora_id_transportadoras_id_fk";
--> statement-breakpoint
ALTER TABLE "materiais" DROP CONSTRAINT "materiais_compradora_id_compradoras_id_fk";
--> statement-breakpoint
ALTER TABLE "materiais" DROP CONSTRAINT "materiais_material_na_coleta_id_materiais_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_cacamba_id_cacambas_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_local_origem_id_locais_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_local_destino_id_locais_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_subcontratada_id_subcontratadas_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_material_id_materiais_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_usuario_id_usuarios_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_nf_preenchida_por_id_usuarios_id_fk";
--> statement-breakpoint
ALTER TABLE "movimentacoes" DROP CONSTRAINT "movimentacoes_estorna_movimentacao_id_movimentacoes_id_fk";
--> statement-breakpoint
ALTER TABLE "programacoes_coleta" DROP CONSTRAINT "programacoes_coleta_cacamba_id_cacambas_id_fk";
--> statement-breakpoint
ALTER TABLE "programacoes_coleta" DROP CONSTRAINT "programacoes_coleta_compradora_id_compradoras_id_fk";
--> statement-breakpoint
ALTER TABLE "programacoes_coleta" DROP CONSTRAINT "programacoes_coleta_criado_por_id_usuarios_id_fk";
--> statement-breakpoint
ALTER TABLE "programacoes_coleta" DROP CONSTRAINT "programacoes_coleta_concluida_por_movimentacao_id_movimentacoes_id_fk";
--> statement-breakpoint
ALTER TABLE "usuarios" ALTER COLUMN "perfil" SET DATA TYPE text;--> statement-breakpoint
UPDATE "usuarios" SET "perfil" = CASE "perfil" WHEN 'BALANCA' THEN 'CONTROLE' WHEN 'CAMPO' THEN 'LOGISTICA' ELSE "perfil" END;--> statement-breakpoint
DROP TYPE "public"."perfil_usuario";--> statement-breakpoint
CREATE TYPE "public"."perfil_usuario" AS ENUM('ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR');--> statement-breakpoint
ALTER TABLE "usuarios" ALTER COLUMN "perfil" SET DATA TYPE "public"."perfil_usuario" USING "perfil"::"public"."perfil_usuario";--> statement-breakpoint
DROP INDEX "compradoras_chave_nome_idx";--> statement-breakpoint
DROP INDEX "locais_chave_nome_idx";--> statement-breakpoint
DROP INDEX "materiais_chave_nome_idx";--> statement-breakpoint
DROP INDEX "mov_estorna_movimentacao_unico_idx";--> statement-breakpoint
DROP INDEX "programacoes_cacamba_ativa_uniq";--> statement-breakpoint
DROP INDEX "subcontratadas_chave_nome_idx";--> statement-breakpoint
DROP INDEX "transportadoras_chave_nome_idx";--> statement-breakpoint
ALTER TABLE "cacambas" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "compradoras" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "locais" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "materiais" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "subcontratadas" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "transportadoras" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
UPDATE "transportadoras" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "compradoras" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "materiais" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "locais" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "subcontratadas" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "cacambas" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "movimentacoes" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
UPDATE "programacoes_coleta" SET "tenant_id" = '00000000-0000-4000-8000-000000000000' WHERE "tenant_id" IS NULL;--> statement-breakpoint
ALTER TABLE "cacambas" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "compradoras" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "locais" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "materiais" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "movimentacoes" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "subcontratadas" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transportadoras" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "compradoras" ADD CONSTRAINT "compradoras_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "locais" ADD CONSTRAINT "locais_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "subcontratadas" ADD CONSTRAINT "subcontratadas_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "transportadoras" ADD CONSTRAINT "transportadoras_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_tenant_id_uniq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_proprietario_fk" FOREIGN KEY ("tenant_id","proprietario_id") REFERENCES "public"."transportadoras"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_local_fk" FOREIGN KEY ("tenant_id","local_id") REFERENCES "public"."locais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_subcontratada_fk" FOREIGN KEY ("tenant_id","subcontratada_id") REFERENCES "public"."subcontratadas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_material_atual_fk" FOREIGN KEY ("tenant_id","material_atual_id") REFERENCES "public"."materiais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_tenant_material_padrao_fk" FOREIGN KEY ("tenant_id","material_padrao_id") REFERENCES "public"."materiais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compradoras" ADD CONSTRAINT "compradoras_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compradoras" ADD CONSTRAINT "compradoras_tenant_transportadora_fk" FOREIGN KEY ("tenant_id","transportadora_id") REFERENCES "public"."transportadoras"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locais" ADD CONSTRAINT "locais_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_tenant_compradora_fk" FOREIGN KEY ("tenant_id","compradora_id") REFERENCES "public"."compradoras"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_tenant_coleta_fk" FOREIGN KEY ("tenant_id","material_na_coleta_id") REFERENCES "public"."materiais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_cacamba_fk" FOREIGN KEY ("tenant_id","cacamba_id") REFERENCES "public"."cacambas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_local_origem_fk" FOREIGN KEY ("tenant_id","local_origem_id") REFERENCES "public"."locais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_local_destino_fk" FOREIGN KEY ("tenant_id","local_destino_id") REFERENCES "public"."locais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_subcontratada_fk" FOREIGN KEY ("tenant_id","subcontratada_id") REFERENCES "public"."subcontratadas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_material_fk" FOREIGN KEY ("tenant_id","material_id") REFERENCES "public"."materiais"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_usuario_fk" FOREIGN KEY ("tenant_id","usuario_id") REFERENCES "public"."usuarios"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_nf_usuario_fk" FOREIGN KEY ("tenant_id","nf_preenchida_por_id") REFERENCES "public"."usuarios"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_tenant_estorna_fk" FOREIGN KEY ("tenant_id","estorna_movimentacao_id") REFERENCES "public"."movimentacoes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_coleta_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_tenant_cacamba_fk" FOREIGN KEY ("tenant_id","cacamba_id") REFERENCES "public"."cacambas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_tenant_compradora_fk" FOREIGN KEY ("tenant_id","compradora_id") REFERENCES "public"."compradoras"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_tenant_usuario_fk" FOREIGN KEY ("tenant_id","criado_por_id") REFERENCES "public"."usuarios"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacoes_coleta" ADD CONSTRAINT "programacoes_tenant_movimentacao_fk" FOREIGN KEY ("tenant_id","concluida_por_movimentacao_id") REFERENCES "public"."movimentacoes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subcontratadas" ADD CONSTRAINT "subcontratadas_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportadoras" ADD CONSTRAINT "transportadoras_tenant_id_empresas_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cacambas_tenant_numero_unique" ON "cacambas" USING btree ("tenant_id","numero");--> statement-breakpoint
CREATE INDEX "cacambas_tenant_status_idx" ON "cacambas" USING btree ("tenant_id","status_carga");--> statement-breakpoint
CREATE UNIQUE INDEX "compradoras_tenant_nome_unique" ON "compradoras" USING btree ("tenant_id","nome");--> statement-breakpoint
CREATE INDEX "compradoras_tenant_idx" ON "compradoras" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "locais_tenant_nome_unique" ON "locais" USING btree ("tenant_id","nome");--> statement-breakpoint
CREATE INDEX "locais_tenant_idx" ON "locais" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "materiais_tenant_nome_unique" ON "materiais" USING btree ("tenant_id","nome");--> statement-breakpoint
CREATE INDEX "materiais_tenant_idx" ON "materiais" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "mov_tenant_data_idx" ON "movimentacoes" USING btree ("tenant_id","data_hora");--> statement-breakpoint
CREATE INDEX "programacoes_tenant_data_status_idx" ON "programacoes_coleta" USING btree ("tenant_id","data_prevista","status");--> statement-breakpoint
CREATE UNIQUE INDEX "subcontratadas_tenant_nome_unique" ON "subcontratadas" USING btree ("tenant_id","nome");--> statement-breakpoint
CREATE INDEX "subcontratadas_tenant_idx" ON "subcontratadas" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transportadoras_tenant_nome_unique" ON "transportadoras" USING btree ("tenant_id","nome");--> statement-breakpoint
CREATE INDEX "transportadoras_tenant_idx" ON "transportadoras" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "compradoras_chave_nome_idx" ON "compradoras" USING btree ("tenant_id",chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "locais_chave_nome_idx" ON "locais" USING btree ("tenant_id",chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "materiais_chave_nome_idx" ON "materiais" USING btree ("tenant_id",chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "mov_estorna_movimentacao_unico_idx" ON "movimentacoes" USING btree ("tenant_id","estorna_movimentacao_id");--> statement-breakpoint
CREATE UNIQUE INDEX "programacoes_cacamba_ativa_uniq" ON "programacoes_coleta" USING btree ("tenant_id","cacamba_id") WHERE "programacoes_coleta"."status" = 'AGENDADA';--> statement-breakpoint
CREATE UNIQUE INDEX "subcontratadas_chave_nome_idx" ON "subcontratadas" USING btree ("tenant_id",chave_nome("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "transportadoras_chave_nome_idx" ON "transportadoras" USING btree ("tenant_id",chave_nome("nome"));
