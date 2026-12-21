import {
  pgTable,
  pgEnum,
  varchar,
  decimal,
  date,
  timestamp,
  serial,
  uuid,
  integer,
  boolean,
  text,
  jsonb,
  index,
  uniqueIndex,
  check,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// ───────── Enums ─────────
export const tipoRecipienteEnum = pgEnum('tipo_recipiente', [
  'ROLL_ON_ECOLOGICA',
  'ROLL_ON_RETA',
  'POLI_ECOLOGICA',
  'POLI_CONVENCIONAL',
]);
export const perfilUsoEnum = pgEnum('perfil_uso', ['GIRO_SUBCONTRATADA', 'SOMENTE_FIXA']);
export const funcaoLocalEnum = pgEnum('funcao_local', [
  'VAZIAS_GIRO',
  'FIXAS',
  'CHEIAS_VENDA',
  'MISTO',
  'FORA_OPERACAO',
]);
export const statusCargaEnum = pgEnum('status_carga', ['VAZIA', 'EM_ENCHIMENTO', 'CHEIA_P_VENDA', 'COLETADA']);
export const tipoOperacaoEnum = pgEnum('tipo_operacao', [
  'SAIDA_VAZIA',
  'RETORNO_CHEIA',
  'VENDA_COLETA',
  'RETORNO_COMPRADORA',
  'MOVIMENTACAO_INTERNA',
  'CORRECAO_NF',
  'TROCA_FIXA',
  'ESTORNO',
]);

export interface EstadoAnteriorCacamba {
  localId: number | null;
  subcontratadaId: number | null;
  statusCarga: (typeof statusCargaEnum.enumValues)[number];
  materialAtualId: number | null;
  bloqueada: boolean;
}
export const perfilUsuarioEnum = pgEnum('perfil_usuario', ['ADMIN', 'BALANCA', 'CAMPO']);
export const statusProgramacaoEnum = pgEnum('status_programacao', ['AGENDADA', 'CONCLUIDA', 'CANCELADA']);
export const estadoEmpresaEnum = pgEnum('estado_empresa', ['ATIVA', 'SUSPENSA', 'EM_EXCLUSAO', 'ENCERRADA']);

export const EMPRESA_DEMO_ID = '00000000-0000-4000-8000-000000000000';
export const EMPRESA_DEMO_CODIGO = 'demo';

// ───────── Empresas e controle de login (lista explicita de tabelas globais) ─────────
export const empresas = pgTable('empresas', {
  id: uuid('id').defaultRandom().primaryKey(),
  codigo: varchar('codigo', { length: 50 }).notNull().unique(),
  nome: varchar('nome', { length: 120 }).notNull(),
  estado: estadoEmpresaEnum('estado').default('ATIVA').notNull(),
  criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const tentativasLogin = pgTable('tentativas_login', {
  chaveConta: varchar('chave_conta', { length: 64 }).primaryKey(),
  falhas: integer('falhas').default(0).notNull(),
  bloqueadoAte: timestamp('bloqueado_ate', { withTimezone: true }),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// chave_nome() vem da migration 0006: ignora maiúsculas, acentos e espaços repetidos
const nomeUnico = (tabela: string, nome: AnyPgColumn) =>
  uniqueIndex(`${tabela}_chave_nome_idx`).on(sql`chave_nome(${nome})`);

// ───────── Cadastros ─────────
export const transportadoras = pgTable(
  'transportadoras',
  {
    id: serial('id').primaryKey(),
    nome: varchar('nome', { length: 100 }).notNull().unique(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [nomeUnico('transportadoras', t.nome)],
);

export const compradoras = pgTable(
  'compradoras',
  {
    id: serial('id').primaryKey(),
    nome: varchar('nome', { length: 100 }).notNull().unique(),
    transportadoraId: integer('transportadora_id')
      .notNull()
      .references(() => transportadoras.id),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [nomeUnico('compradoras', t.nome)],
);

export const materiais = pgTable(
  'materiais',
  {
    id: serial('id').primaryKey(),
    nome: varchar('nome', { length: 100 }).notNull().unique(),
    compradoraId: integer('compradora_id')
      .notNull()
      .references(() => compradoras.id),
    // material com que ele sai na coleta (ex.: titânio -> titânio contaminado); vazio = sai como é
    materialNaColetaId: integer('material_na_coleta_id').references((): AnyPgColumn => materiais.id),
    ativo: boolean('ativo').default(true).notNull(),
    // false = só pode ir em roll-on (ex.: Fios de Cobre); poli não oferece esse material
    permitePoli: boolean('permite_poli').default(true).notNull(),
  },
  (t) => [
    nomeUnico('materiais', t.nome),
    check('material_coleta_diferente', sql`${t.materialNaColetaId} IS NULL OR ${t.materialNaColetaId} <> ${t.id}`),
  ],
);

export const locais = pgTable(
  'locais',
  {
    id: serial('id').primaryKey(),
    nome: varchar('nome', { length: 100 }).notNull().unique(),
    funcao: funcaoLocalEnum('funcao').notNull(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [nomeUnico('locais', t.nome)],
);

export const subcontratadas = pgTable(
  'subcontratadas',
  {
    id: serial('id').primaryKey(),
    nome: varchar('nome', { length: 100 }).notNull().unique(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [nomeUnico('subcontratadas', t.nome)],
);

export const usuarios = pgTable(
  'usuarios',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    nome: varchar('nome', { length: 100 }).notNull(),
    email: varchar('email', { length: 150 }).notNull(),
    senhaHash: varchar('senha_hash', { length: 255 }).notNull(),
    perfil: perfilUsuarioEnum('perfil').notNull(),
    ativo: boolean('ativo').default(true).notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('usuarios_tenant_email_idx').on(t.tenantId, t.email),
    index('usuarios_tenant_idx').on(t.tenantId),
  ],
);

// ───────── Caçambas ─────────
export const cacambas = pgTable(
  'cacambas',
  {
    id: serial('id').primaryKey(),
    numero: varchar('numero', { length: 50 }).notNull().unique(),
    tipoRecipiente: tipoRecipienteEnum('tipo_recipiente').notNull(),
    perfilUso: perfilUsoEnum('perfil_uso').notNull(),
    taraPadraoKg: decimal('tara_padrao_kg', { precision: 10, scale: 2 }).notNull(),
    proprietarioId: integer('proprietario_id')
      .notNull()
      .references(() => transportadoras.id),
    localId: integer('local_id').references(() => locais.id),
    subcontratadaId: integer('subcontratada_id').references(() => subcontratadas.id),
    materialAtualId: integer('material_atual_id').references(() => materiais.id),
    materialPadraoId: integer('material_padrao_id').references(() => materiais.id),
    statusCarga: statusCargaEnum('status_carga').notNull(),
    bloqueada: boolean('bloqueada').default(false).notNull(),
    dataAtualizacao: timestamp('data_atualizacao', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    versaoBackend: integer('versao_backend').default(1).notNull(),
  },
  (t) => [
    check('cacamba_em_um_unico_lugar', sql`(${t.localId} IS NULL) <> (${t.subcontratadaId} IS NULL)`),
    index('cacambas_status_idx').on(t.statusCarga),
    index('cacambas_local_idx').on(t.localId),
    index('cacambas_subcontratada_idx').on(t.subcontratadaId),
    check('bloqueada_so_se_cheia', sql`NOT ${t.bloqueada} OR ${t.statusCarga} = 'CHEIA_P_VENDA'`),
  ],
);

// ───────── Movimentações ─────────
export const movimentacoes = pgTable(
  'movimentacoes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataHora: timestamp('data_hora', { withTimezone: true }).defaultNow().notNull(), // quando aconteceu
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(), // quando foi lançado
    tipoOperacao: tipoOperacaoEnum('tipo_operacao').notNull(),
    cacambaId: integer('cacamba_id')
      .notNull()
      .references(() => cacambas.id),
    localOrigemId: integer('local_origem_id').references(() => locais.id),
    localDestinoId: integer('local_destino_id').references(() => locais.id),
    subcontratadaId: integer('subcontratada_id').references(() => subcontratadas.id),
    materialId: integer('material_id').references(() => materiais.id),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    motorista: varchar('motorista', { length: 100 }),
    taraKg: decimal('tara_kg', { precision: 10, scale: 2 }).notNull(), // snapshot da tara no dia
    pesoBrutoKg: decimal('peso_bruto_kg', { precision: 10, scale: 2 }),
    pesoLiquidoKg: decimal('peso_liquido_kg', { precision: 10, scale: 2 }),
    numeroNf: varchar('numero_nf', { length: 50 }),
    nfPreenchidaPorId: integer('nf_preenchida_por_id').references(() => usuarios.id),
    nfPreenchidaEm: timestamp('nf_preenchida_em', { withTimezone: true }),
    pesoNfKg: decimal('peso_nf_kg', { precision: 10, scale: 2 }),
    divergenciaPercentual: decimal('divergencia_percentual', { precision: 10, scale: 2 }),
    justificativa: text('justificativa'),
    grupoTrocaId: uuid('grupo_troca_id'),
    estornaMovimentacaoId: uuid('estorna_movimentacao_id').references((): AnyPgColumn => movimentacoes.id),
    estadoAnteriorCacamba: jsonb('estado_anterior_cacamba').$type<EstadoAnteriorCacamba>(),
    observacao: text('observacao'),
  },
  (t) => [
    check(
      'pesagem_consistente',
      sql`(
    (${t.pesoBrutoKg} IS NULL AND ${t.pesoLiquidoKg} IS NULL)
    OR (${t.pesoBrutoKg} IS NOT NULL
        AND ${t.pesoLiquidoKg} IS NOT NULL
        AND ${t.pesoLiquidoKg} = ${t.pesoBrutoKg} - ${t.taraKg}
        AND ${t.pesoLiquidoKg} >= 0)
  )`,
    ),
    check('peso_nf_positivo', sql`${t.pesoNfKg} IS NULL OR ${t.pesoNfKg} > 0`),
    check('divergencia_exige_peso_nf', sql`${t.divergenciaPercentual} IS NULL OR ${t.pesoNfKg} IS NOT NULL`),
    uniqueIndex('mov_estorna_movimentacao_unico_idx').on(t.estornaMovimentacaoId),
    index('mov_grupo_troca_idx').on(t.grupoTrocaId),
    index('mov_cacamba_data_idx').on(t.cacambaId, t.dataHora),
    index('mov_data_idx').on(t.dataHora),
  ],
);

// ───────── Programações de coleta ─────────
export const programacoesColeta = pgTable(
  'programacoes_coleta',
  {
    id: serial('id').primaryKey(),
    dataPrevista: date('data_prevista').notNull(),
    cacambaId: integer('cacamba_id')
      .notNull()
      .references(() => cacambas.id),
    compradoraId: integer('compradora_id')
      .notNull()
      .references(() => compradoras.id),
    status: statusProgramacaoEnum('status').default('AGENDADA').notNull(),
    observacao: text('observacao'),
    criadoPorId: integer('criado_por_id')
      .notNull()
      .references(() => usuarios.id),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    concluidaPorMovimentacaoId: uuid('concluida_por_movimentacao_id').references(() => movimentacoes.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('programacoes_cacamba_ativa_uniq')
      .on(t.cacambaId)
      .where(sql`${t.status} = 'AGENDADA'`),
    index('programacoes_data_status_idx').on(t.dataPrevista, t.status),
  ],
);

// ───────── Relations ─────────
export const transportadorasRelations = relations(transportadoras, ({ many }) => ({
  compradoras: many(compradoras),
  cacambas: many(cacambas),
}));

export const compradorasRelations = relations(compradoras, ({ one, many }) => ({
  transportadora: one(transportadoras, {
    fields: [compradoras.transportadoraId],
    references: [transportadoras.id],
  }),
  materiais: many(materiais),
}));

export const materiaisRelations = relations(materiais, ({ one }) => ({
  compradora: one(compradoras, {
    fields: [materiais.compradoraId],
    references: [compradoras.id],
  }),
}));

export const subcontratadasRelations = relations(subcontratadas, ({ many }) => ({
  cacambas: many(cacambas),
  movimentacoes: many(movimentacoes),
}));

export const usuariosRelations = relations(usuarios, ({ many }) => ({
  movimentacoes: many(movimentacoes),
}));

export const cacambasRelations = relations(cacambas, ({ one, many }) => ({
  proprietario: one(transportadoras, {
    fields: [cacambas.proprietarioId],
    references: [transportadoras.id],
  }),
  local: one(locais, { fields: [cacambas.localId], references: [locais.id] }),
  subcontratada: one(subcontratadas, {
    fields: [cacambas.subcontratadaId],
    references: [subcontratadas.id],
  }),
  materialAtual: one(materiais, {
    fields: [cacambas.materialAtualId],
    references: [materiais.id],
  }),
  movimentacoes: many(movimentacoes),
}));

export const movimentacoesRelations = relations(movimentacoes, ({ one }) => ({
  cacamba: one(cacambas, {
    fields: [movimentacoes.cacambaId],
    references: [cacambas.id],
  }),
  localOrigem: one(locais, {
    fields: [movimentacoes.localOrigemId],
    references: [locais.id],
    relationName: 'origem',
  }),
  localDestino: one(locais, {
    fields: [movimentacoes.localDestinoId],
    references: [locais.id],
    relationName: 'destino',
  }),
  subcontratada: one(subcontratadas, {
    fields: [movimentacoes.subcontratadaId],
    references: [subcontratadas.id],
  }),
  material: one(materiais, {
    fields: [movimentacoes.materialId],
    references: [materiais.id],
  }),
  usuario: one(usuarios, {
    fields: [movimentacoes.usuarioId],
    references: [usuarios.id],
  }),
}));
