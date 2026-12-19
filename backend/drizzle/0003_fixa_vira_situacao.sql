ALTER TABLE "cacambas" ALTER COLUMN "perfil_uso" SET DATA TYPE text;--> statement-breakpoint
UPDATE "cacambas" SET "perfil_uso" = 'SOMENTE_FIXA' WHERE "perfil_uso" = 'FIXA' AND "numero" LIKE 'RBB%';--> statement-breakpoint
UPDATE "cacambas" SET "perfil_uso" = 'GIRO_SUBCONTRATADA' WHERE "perfil_uso" = 'FIXA';--> statement-breakpoint
DROP TYPE "public"."perfil_uso";--> statement-breakpoint
CREATE TYPE "public"."perfil_uso" AS ENUM('GIRO_SUBCONTRATADA', 'SOMENTE_FIXA');--> statement-breakpoint
ALTER TABLE "cacambas" ALTER COLUMN "perfil_uso" SET DATA TYPE "public"."perfil_uso" USING "perfil_uso"::"public"."perfil_uso";