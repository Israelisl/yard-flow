CREATE TYPE "public"."funcao_local" AS ENUM('VAZIAS_GIRO', 'FIXAS', 'CHEIAS_VENDA', 'MISTO', 'FORA_OPERACAO');--> statement-breakpoint
CREATE TYPE "public"."perfil_uso" AS ENUM('GIRO_SUBCONTRATADA', 'FIXA');--> statement-breakpoint
CREATE TYPE "public"."perfil_usuario" AS ENUM('ADMIN', 'BALANCA', 'CAMPO');--> statement-breakpoint
CREATE TYPE "public"."status_carga" AS ENUM('VAZIA', 'EM_ENCHIMENTO', 'CHEIA_P_VENDA', 'COLETADA');--> statement-breakpoint
CREATE TYPE "public"."tipo_operacao" AS ENUM('SAIDA_VAZIA', 'RETORNO_CHEIA', 'VENDA_COLETA', 'RETORNO_COMPRADORA');--> statement-breakpoint
CREATE TYPE "public"."tipo_recipiente" AS ENUM('ROLL_ON_ECOLOGICA', 'ROLL_ON_RETA', 'POLI_ECOLOGICA', 'POLI_CONVENCIONAL');--> statement-breakpoint
CREATE TABLE "cacambas" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(50) NOT NULL,
	"tipo_recipiente" "tipo_recipiente" NOT NULL,
	"perfil_uso" "perfil_uso" NOT NULL,
	"tara_padrao_kg" numeric(10, 2) NOT NULL,
	"proprietario_id" integer NOT NULL,
	"local_id" integer,
	"subcontratada_id" integer,
	"material_atual_id" integer,
	"status_carga" "status_carga" NOT NULL,
	"data_atualizacao" timestamp with time zone DEFAULT now() NOT NULL,
	"versao_backend" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "cacambas_numero_unique" UNIQUE("numero"),
	CONSTRAINT "cacamba_em_um_unico_lugar" CHECK (("cacambas"."local_id" IS NULL) <> ("cacambas"."subcontratada_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "compradoras" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" varchar(100) NOT NULL,
	"transportadora_id" integer NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "compradoras_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "locais" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" varchar(100) NOT NULL,
	"funcao" "funcao_local" NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "locais_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "materiais" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" varchar(100) NOT NULL,
	"compradora_id" integer NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "materiais_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "movimentacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_hora" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"tipo_operacao" "tipo_operacao" NOT NULL,
	"cacamba_id" integer NOT NULL,
	"local_origem_id" integer,
	"local_destino_id" integer,
	"subcontratada_id" integer,
	"material_id" integer,
	"usuario_id" integer NOT NULL,
	"motorista" varchar(100),
	"tara_kg" numeric(10, 2) NOT NULL,
	"peso_bruto_kg" numeric(10, 2),
	"peso_liquido_kg" numeric(10, 2),
	"numero_nf" varchar(50),
	"observacao" text,
	CONSTRAINT "pesagem_consistente" CHECK ((
    ("movimentacoes"."peso_bruto_kg" IS NULL AND "movimentacoes"."peso_liquido_kg" IS NULL)
    OR ("movimentacoes"."peso_bruto_kg" IS NOT NULL
        AND "movimentacoes"."peso_liquido_kg" IS NOT NULL
        AND "movimentacoes"."peso_liquido_kg" = "movimentacoes"."peso_bruto_kg" - "movimentacoes"."tara_kg"
        AND "movimentacoes"."peso_liquido_kg" >= 0)
  ))
);
--> statement-breakpoint
CREATE TABLE "subcontratadas" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" varchar(100) NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "subcontratadas_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "transportadoras" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" varchar(100) NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "transportadoras_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" varchar(100) NOT NULL,
	"email" varchar(150) NOT NULL,
	"senha_hash" varchar(255) NOT NULL,
	"perfil" "perfil_usuario" NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_proprietario_id_transportadoras_id_fk" FOREIGN KEY ("proprietario_id") REFERENCES "public"."transportadoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_local_id_locais_id_fk" FOREIGN KEY ("local_id") REFERENCES "public"."locais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_subcontratada_id_subcontratadas_id_fk" FOREIGN KEY ("subcontratada_id") REFERENCES "public"."subcontratadas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cacambas" ADD CONSTRAINT "cacambas_material_atual_id_materiais_id_fk" FOREIGN KEY ("material_atual_id") REFERENCES "public"."materiais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compradoras" ADD CONSTRAINT "compradoras_transportadora_id_transportadoras_id_fk" FOREIGN KEY ("transportadora_id") REFERENCES "public"."transportadoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_compradora_id_compradoras_id_fk" FOREIGN KEY ("compradora_id") REFERENCES "public"."compradoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_cacamba_id_cacambas_id_fk" FOREIGN KEY ("cacamba_id") REFERENCES "public"."cacambas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_local_origem_id_locais_id_fk" FOREIGN KEY ("local_origem_id") REFERENCES "public"."locais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_local_destino_id_locais_id_fk" FOREIGN KEY ("local_destino_id") REFERENCES "public"."locais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_subcontratada_id_subcontratadas_id_fk" FOREIGN KEY ("subcontratada_id") REFERENCES "public"."subcontratadas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_material_id_materiais_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materiais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentacoes" ADD CONSTRAINT "movimentacoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cacambas_status_idx" ON "cacambas" USING btree ("status_carga");--> statement-breakpoint
CREATE INDEX "cacambas_local_idx" ON "cacambas" USING btree ("local_id");--> statement-breakpoint
CREATE INDEX "cacambas_subcontratada_idx" ON "cacambas" USING btree ("subcontratada_id");--> statement-breakpoint
CREATE INDEX "mov_cacamba_data_idx" ON "movimentacoes" USING btree ("cacamba_id","data_hora");--> statement-breakpoint
CREATE INDEX "mov_data_idx" ON "movimentacoes" USING btree ("data_hora");