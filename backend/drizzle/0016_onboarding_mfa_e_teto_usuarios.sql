ALTER TABLE "empresas" ADD COLUMN "limite_usuarios" integer DEFAULT 25 NOT NULL;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "mfa_verificado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "reautenticado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "troca_senha_obrigatoria" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "senha_temporaria_expira_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_obrigatorio" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_ativo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_segredo" varchar(128);--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_ultimo_passo_usado" integer;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_falhas" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_bloqueado_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "mfa_codigos_recuperacao" jsonb DEFAULT '[]'::jsonb NOT NULL;