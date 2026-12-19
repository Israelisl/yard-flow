ALTER TABLE "cacambas" ADD COLUMN "material_padrao_id" integer;--> statement-breakpoint
ALTER TABLE "materiais" ADD COLUMN "permite_poli" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_material_padrao_id_materiais_id_fk" FOREIGN KEY ("material_padrao_id") REFERENCES "public"."materiais"("id") ON DELETE no action ON UPDATE no action;