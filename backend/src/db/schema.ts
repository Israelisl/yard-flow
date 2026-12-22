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
  unique,
  uniqueIndex,
  foreignKey,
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
export const perfilUsuarioEnum = pgEnum('perfil_usuario', ['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR']);
export const statusProgramacaoEnum = pgEnum('status_programacao', ['AGENDADA', 'CONCLUIDA', 'CANCELADA']);
export const estadoEmpresaEnum = pgEnum('estado_empresa', ['ATIVA', 'SUSPENSA', 'EM_EXCLUSAO', 'ENCERRADA']);

export const EMPRESA_DEMO_ID = '00000000-0000-4000-8000-000000000000';
export const EMPRESA_DEMO_CODIGO = 'demo';

// ───────── Empresas e controle de login (lista explícita de tabelas globais) ─────────
export const empresas = pgTable('empresas', {
  id: uuid('id').defaultRandom().primaryKey(),
  codigo: varchar('codigo', { length: 50 }).notNull().unique(),
  nome: varchar('nome', { length: 120 }).notNull(),
  estado: estadoEmpresaEnum('estado').default('ATIVA').notNull(),
  limiteUsuarios: integer('limite_usuarios').default(25).notNull(),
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

// chave_nome() vem da migration 0006: ignora maiúsculas, acentos e espaços repetidos (isolado por tenant_id)
const nomeUnicoPorEmpresa = (tabela: string, tenantId: AnyPgColumn, nome: AnyPgColumn) =>
  uniqueIndex(`${tabela}_chave_nome_idx`).on(tenantId, sql`chave_nome(${nome})`);

// ───────── Cadastros ─────────
export const transportadoras = pgTable(
  'transportadoras',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    nome: varchar('nome', { length: 100 }).notNull(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [
    unique('transportadoras_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('transportadoras_tenant_nome_unique').on(t.tenantId, t.nome),
    nomeUnicoPorEmpresa('transportadoras', t.tenantId, t.nome),
    index('transportadoras_tenant_idx').on(t.tenantId),
  ],
);

export const compradoras = pgTable(
  'compradoras',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    nome: varchar('nome', { length: 100 }).notNull(),
    transportadoraId: integer('transportadora_id').notNull(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [
    unique('compradoras_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('compradoras_tenant_nome_unique').on(t.tenantId, t.nome),
    nomeUnicoPorEmpresa('compradoras', t.tenantId, t.nome),
    foreignKey({
      columns: [t.tenantId, t.transportadoraId],
      foreignColumns: [transportadoras.tenantId, transportadoras.id],
      name: 'compradoras_tenant_transportadora_fk',
    }),
    index('compradoras_tenant_idx').on(t.tenantId),
  ],
);

export const materiais = pgTable(
  'materiais',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    nome: varchar('nome', { length: 100 }).notNull(),
    compradoraId: integer('compradora_id').notNull(),
    // material com que ele sai na coleta (ex.: titânio -> titânio contaminado); vazio = sai como é
    materialNaColetaId: integer('material_na_coleta_id'),
    ativo: boolean('ativo').default(true).notNull(),
    // false = só pode ir em roll-on (ex.: Fios de Cobre); poli não oferece esse material
    permitePoli: boolean('permite_poli').default(true).notNull(),
  },
  (t) => [
    unique('materiais_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('materiais_tenant_nome_unique').on(t.tenantId, t.nome),
    nomeUnicoPorEmpresa('materiais', t.tenantId, t.nome),
    foreignKey({
      columns: [t.tenantId, t.compradoraId],
      foreignColumns: [compradoras.tenantId, compradoras.id],
      name: 'materiais_tenant_compradora_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.materialNaColetaId],
      foreignColumns: [t.tenantId, t.id],
      name: 'materiais_tenant_coleta_fk',
    }),
    check('material_coleta_diferente', sql`${t.materialNaColetaId} IS NULL OR ${t.materialNaColetaId} <> ${t.id}`),
    index('materiais_tenant_idx').on(t.tenantId),
  ],
);

export const locais = pgTable(
  'locais',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    nome: varchar('nome', { length: 100 }).notNull(),
    funcao: funcaoLocalEnum('funcao').notNull(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [
    unique('locais_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('locais_tenant_nome_unique').on(t.tenantId, t.nome),
    nomeUnicoPorEmpresa('locais', t.tenantId, t.nome),
    index('locais_tenant_idx').on(t.tenantId),
  ],
);

export const subcontratadas = pgTable(
  'subcontratadas',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    nome: varchar('nome', { length: 100 }).notNull(),
    tipoParceiro: varchar('tipo_parceiro', { length: 40 }).default('SUBCONTRATADA').notNull(),
    ativo: boolean('ativo').default(true).notNull(),
  },
  (t) => [
    unique('subcontratadas_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('subcontratadas_tenant_nome_unique').on(t.tenantId, t.nome),
    nomeUnicoPorEmpresa('subcontratadas', t.tenantId, t.nome),
    index('subcontratadas_tenant_idx').on(t.tenantId),
  ],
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
    trocaSenhaObrigatoria: boolean('troca_senha_obrigatoria').default(false).notNull(),
    senhaTemporariaExpiraEm: timestamp('senha_temporaria_expira_em', { withTimezone: true }),
    mfaObrigatorio: boolean('mfa_obrigatorio').default(false).notNull(),
    mfaAtivo: boolean('mfa_ativo').default(false).notNull(),
    mfaSegredo: varchar('mfa_segredo', { length: 128 }),
    mfaSegredoPendente: varchar('mfa_segredo_pendente', { length: 128 }),
    mfaUltimoPassoUsado: integer('mfa_ultimo_passo_usado'),
    mfaFalhas: integer('mfa_falhas').default(0).notNull(),
    mfaBloqueadoAte: timestamp('mfa_bloqueado_ate', { withTimezone: true }),
    mfaCodigosRecuperacao: jsonb('mfa_codigos_recuperacao').$type<string[]>().default([]).notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    // a linha fica porque o histórico aponta para ela; o e-mail é trocado na exclusão e pode ser usado de novo
    excluidoEm: timestamp('excluido_em', { withTimezone: true }),
    // pedido de "esqueci a senha" em aberto; o reset pelo ADMIN ou um login com sucesso encerra
    resetSolicitadoEm: timestamp('reset_solicitado_em', { withTimezone: true }),
  },
  (t) => [
    check('usuario_excluido_inativo', sql`${t.excluidoEm} IS NULL OR NOT ${t.ativo}`),
    unique('usuarios_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('usuarios_tenant_email_idx').on(t.tenantId, t.email),
    index('usuarios_tenant_idx').on(t.tenantId),
  ],
);

// ───────── Caçambas ─────────
export const cacambas = pgTable(
  'cacambas',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    numero: varchar('numero', { length: 50 }).notNull(),
    tipoRecipiente: tipoRecipienteEnum('tipo_recipiente').notNull(),
    perfilUso: perfilUsoEnum('perfil_uso').notNull(),
    taraPadraoKg: decimal('tara_padrao_kg', { precision: 10, scale: 2 }).notNull(),
    proprietarioId: integer('proprietario_id').notNull(),
    localId: integer('local_id'),
    subcontratadaId: integer('subcontratada_id'),
    materialAtualId: integer('material_atual_id'),
    materialPadraoId: integer('material_padrao_id'),
    statusCarga: statusCargaEnum('status_carga').notNull(),
    bloqueada: boolean('bloqueada').default(false).notNull(),
    // conta os dias parada de quem ainda não tem movimentação: editar o cadastro não pode mexer nela
    dataAtualizacao: timestamp('data_atualizacao', { withTimezone: true }).defaultNow().notNull(),
    versaoBackend: integer('versao_backend').default(1).notNull(),
  },
  (t) => [
    unique('cacambas_tenant_id_uniq').on(t.tenantId, t.id),
    uniqueIndex('cacambas_tenant_numero_unique').on(t.tenantId, t.numero),
    foreignKey({
      columns: [t.tenantId, t.proprietarioId],
      foreignColumns: [transportadoras.tenantId, transportadoras.id],
      name: 'cacambas_tenant_proprietario_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.localId],
      foreignColumns: [locais.tenantId, locais.id],
      name: 'cacambas_tenant_local_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.subcontratadaId],
      foreignColumns: [subcontratadas.tenantId, subcontratadas.id],
      name: 'cacambas_tenant_subcontratada_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.materialAtualId],
      foreignColumns: [materiais.tenantId, materiais.id],
      name: 'cacambas_tenant_material_atual_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.materialPadraoId],
      foreignColumns: [materiais.tenantId, materiais.id],
      name: 'cacambas_tenant_material_padrao_fk',
    }),
    check('cacamba_em_um_unico_lugar', sql`(${t.localId} IS NULL) <> (${t.subcontratadaId} IS NULL)`),
    index('cacambas_tenant_status_idx').on(t.tenantId, t.statusCarga),
    index('cacambas_status_idx').on(t.statusCarga),
    index('cacambas_local_idx').on(t.localId),
    index('cacambas_subcontratada_idx').on(t.subcontratadaId),
    check('bloqueada_so_se_cheia', sql`NOT ${t.bloqueada} OR ${t.statusCarga} = 'CHEIA_P_VENDA'`),
  ],
);

// ───────── Movimentações ─────────
/** O que falta na movimentação para repetir a resposta de um envio já gravado. */
export interface EnvioIdempotente {
  hash: string;
  avisos: Array<{ codigo: string; mensagem: string }>;
  par: { movimentacaoId: string; cacambaId: number } | null;
}

export const movimentacoes = pgTable(
  'movimentacoes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    dataHora: timestamp('data_hora', { withTimezone: true }).defaultNow().notNull(), // quando aconteceu
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(), // quando foi lançado
    tipoOperacao: tipoOperacaoEnum('tipo_operacao').notNull(),
    cacambaId: integer('cacamba_id').notNull(),
    localOrigemId: integer('local_origem_id'),
    localDestinoId: integer('local_destino_id'),
    subcontratadaId: integer('subcontratada_id'),
    materialId: integer('material_id'),
    usuarioId: integer('usuario_id').notNull(),
    motorista: varchar('motorista', { length: 100 }),
    taraKg: decimal('tara_kg', { precision: 10, scale: 2 }).notNull(), // snapshot da tara no dia
    pesoBrutoKg: decimal('peso_bruto_kg', { precision: 10, scale: 2 }),
    pesoLiquidoKg: decimal('peso_liquido_kg', { precision: 10, scale: 2 }),
    numeroNf: varchar('numero_nf', { length: 50 }),
    tipoServicoNf: varchar('tipo_servico_nf', { length: 30 }),
    nfPreenchidaPorId: integer('nf_preenchida_por_id'),
    nfPreenchidaEm: timestamp('nf_preenchida_em', { withTimezone: true }),
    pesoNfKg: decimal('peso_nf_kg', { precision: 10, scale: 2 }),
    divergenciaPercentual: decimal('divergencia_percentual', { precision: 10, scale: 2 }),
    justificativa: text('justificativa'),
    grupoTrocaId: uuid('grupo_troca_id'),
    estornaMovimentacaoId: uuid('estorna_movimentacao_id'),
    estadoAnteriorCacamba: jsonb('estado_anterior_cacamba').$type<EstadoAnteriorCacamba>(),
    observacao: text('observacao'),
    chaveIdempotencia: varchar('chave_idempotencia', { length: 64 }),
    envioIdempotente: jsonb('envio_idempotente').$type<EnvioIdempotente>(),
  },
  (t) => [
    unique('movimentacoes_tenant_id_uniq').on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.cacambaId],
      foreignColumns: [cacambas.tenantId, cacambas.id],
      name: 'movimentacoes_tenant_cacamba_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.localOrigemId],
      foreignColumns: [locais.tenantId, locais.id],
      name: 'movimentacoes_tenant_local_origem_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.localDestinoId],
      foreignColumns: [locais.tenantId, locais.id],
      name: 'movimentacoes_tenant_local_destino_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.subcontratadaId],
      foreignColumns: [subcontratadas.tenantId, subcontratadas.id],
      name: 'movimentacoes_tenant_subcontratada_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.materialId],
      foreignColumns: [materiais.tenantId, materiais.id],
      name: 'movimentacoes_tenant_material_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.usuarioId],
      foreignColumns: [usuarios.tenantId, usuarios.id],
      name: 'movimentacoes_tenant_usuario_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.nfPreenchidaPorId],
      foreignColumns: [usuarios.tenantId, usuarios.id],
      name: 'movimentacoes_tenant_nf_usuario_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.estornaMovimentacaoId],
      foreignColumns: [t.tenantId, t.id],
      name: 'movimentacoes_tenant_estorna_fk',
    }),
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
    uniqueIndex('mov_estorna_movimentacao_unico_idx').on(t.tenantId, t.estornaMovimentacaoId),
    uniqueIndex('mov_chave_idempotencia_unico_idx').on(t.tenantId, t.chaveIdempotencia),
    index('mov_grupo_troca_idx').on(t.grupoTrocaId),
    index('mov_cacamba_data_idx').on(t.cacambaId, t.dataHora),
    index('mov_tenant_data_idx').on(t.tenantId, t.dataHora),
    index('mov_data_idx').on(t.dataHora),
  ],
);

// ───────── Programações de coleta ─────────
export const programacoesColeta = pgTable(
  'programacoes_coleta',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    dataPrevista: date('data_prevista').notNull(),
    cacambaId: integer('cacamba_id').notNull(),
    compradoraId: integer('compradora_id').notNull(),
    status: statusProgramacaoEnum('status').default('AGENDADA').notNull(),
    observacao: text('observacao'),
    criadoPorId: integer('criado_por_id').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    concluidaPorMovimentacaoId: uuid('concluida_por_movimentacao_id'),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.cacambaId],
      foreignColumns: [cacambas.tenantId, cacambas.id],
      name: 'programacoes_tenant_cacamba_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.compradoraId],
      foreignColumns: [compradoras.tenantId, compradoras.id],
      name: 'programacoes_tenant_compradora_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.criadoPorId],
      foreignColumns: [usuarios.tenantId, usuarios.id],
      name: 'programacoes_tenant_usuario_fk',
    }),
    foreignKey({
      columns: [t.tenantId, t.concluidaPorMovimentacaoId],
      foreignColumns: [movimentacoes.tenantId, movimentacoes.id],
      name: 'programacoes_tenant_movimentacao_fk',
    }),
    uniqueIndex('programacoes_cacamba_ativa_uniq')
      .on(t.tenantId, t.cacambaId)
      .where(sql`${t.status} = 'AGENDADA'`),
    index('programacoes_tenant_data_status_idx').on(t.tenantId, t.dataPrevista, t.status),
    index('programacoes_data_status_idx').on(t.dataPrevista, t.status),
  ],
);

// ───────── Auditoria (somente acréscimo, protegida por FORCE RLS) ─────────
export const auditoria = pgTable(
  'auditoria',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    autorUsuarioId: integer('autor_usuario_id'),
    autorTipo: varchar('autor_tipo', { length: 30 }).notNull(),
    acao: varchar('acao', { length: 80 }).notNull(),
    alvoTipo: varchar('alvo_tipo', { length: 60 }).notNull(),
    alvoId: varchar('alvo_id', { length: 120 }).notNull(),
    estadoAnterior: jsonb('estado_anterior').$type<Record<string, unknown> | null>(),
    estadoNovo: jsonb('estado_novo').$type<Record<string, unknown> | null>(),
    motivo: text('motivo'),
    requestId: varchar('request_id', { length: 64 }),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.autorUsuarioId],
      foreignColumns: [usuarios.tenantId, usuarios.id],
      name: 'auditoria_tenant_autor_fk',
    }),
    index('auditoria_tenant_criado_idx').on(t.tenantId, t.criadoEm),
    index('auditoria_tenant_acao_idx').on(t.tenantId, t.acao),
  ],
);

// ───────── Sessões revogáveis no servidor (somente SHA-256 do token, protegida por FORCE RLS) ─────────
export const sessoes = pgTable(
  'sessoes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    usuarioId: integer('usuario_id').notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    criadaEm: timestamp('criada_em', { withTimezone: true }).defaultNow().notNull(),
    ultimoAcessoEm: timestamp('ultimo_acesso_em', { withTimezone: true }).defaultNow().notNull(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    revogadaEm: timestamp('revogada_em', { withTimezone: true }),
    mfaVerificadoEm: timestamp('mfa_verificado_em', { withTimezone: true }),
    reautenticadoEm: timestamp('reautenticado_em', { withTimezone: true }),
    ipCriacao: varchar('ip_criacao', { length: 64 }),
  },
  (t) => [
    uniqueIndex('sessoes_tenant_token_hash_uniq').on(t.tenantId, t.tokenHash),
    foreignKey({
      columns: [t.tenantId, t.usuarioId],
      foreignColumns: [usuarios.tenantId, usuarios.id],
      name: 'sessoes_tenant_usuario_fk',
    }),
    index('sessoes_tenant_usuario_idx').on(t.tenantId, t.usuarioId),
    index('sessoes_expira_em_idx').on(t.expiraEm),
    index('sessoes_revogada_em_idx').on(t.revogadaEm),
  ],
);

// ───────── Configurações por empresa (protegida por FORCE RLS) ─────────
export interface RotulosPerfis {
  ADMIN: string;
  CONTROLE: string;
  LOGISTICA: string;
  AUDITOR: string;
}

export const ROTULOS_PERFIS_PADRAO: RotulosPerfis = {
  ADMIN: 'Administrador',
  CONTROLE: 'Controle',
  LOGISTICA: 'Logística',
  AUDITOR: 'Auditor',
};

export const configuracoesEmpresa = pgTable('configuracoes_empresa', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => empresas.id),
  rotulosPerfis: jsonb('rotulos_perfis').$type<RotulosPerfis>().default(ROTULOS_PERFIS_PADRAO).notNull(),
  auditorVerMotoristaReal: boolean('auditor_ver_motorista_real').default(false).notNull(),
  nomeRecipiente: varchar('nome_recipiente', { length: 60 }).default('Caçamba').notNull(),
  prefixosCacamba: jsonb('prefixos_cacamba').$type<string[]>().default(['R', 'P']).notNull(),
  toleranciaPesoPercent: decimal('tolerancia_peso_percent', { precision: 5, scale: 2 }).default('4.00').notNull(),
  comparacaoPesoAtiva: boolean('comparacao_peso_ativa').default(true).notNull(),
  painelPatioInternoAtivo: boolean('painel_patio_interno_ativo').default(false).notNull(),
  diasCacambaParada: integer('dias_cacamba_parada').default(15).notNull(),
  tetoDiasParada: integer('teto_dias_parada').default(90).notNull(),
  limiteLocais: integer('limite_locais').default(50).notNull(),
  limiteLinhasExportacao: integer('limite_linhas_exportacao').default(5000).notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ───────── Mapeamento estável pseudônimo -> motorista por empresa (protegida por FORCE RLS) ─────────
export const motoristaPseudonimos = pgTable(
  'motorista_pseudonimos',
  {
    id: serial('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    chaveMotorista: varchar('chave_motorista', { length: 120 }).notNull(),
    codigo: integer('codigo').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('motorista_pseudonimos_tenant_chave_uniq').on(t.tenantId, t.chaveMotorista),
    uniqueIndex('motorista_pseudonimos_tenant_codigo_uniq').on(t.tenantId, t.codigo),
  ],
);

// ───────── Cofre de credenciais de integração por empresa (AES-256-GCM + AAD, FORCE RLS) ─────────
export const integracoesEspelho = pgTable('integracoes_espelho', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => empresas.id),
  ativo: boolean('ativo').default(false).notNull(),
  credenciaisCifradas: text('credenciais_cifradas').notNull(),
  ivBase64: varchar('iv_base64', { length: 32 }).notNull(),
  authTagBase64: varchar('auth_tag_base64', { length: 32 }).notNull(),
  keyVersion: integer('key_version').default(1).notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ───────── Fila simples de espelho de planilha no Postgres (FOR UPDATE SKIP LOCKED, FORCE RLS) ─────────
export const filaEspelhoPlanilha = pgTable(
  'fila_espelho_planilha',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    evento: varchar('evento', { length: 60 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    status: varchar('status', { length: 24 }).default('PENDENTE').notNull(),
    tentativas: integer('tentativas').default(0).notNull(),
    ultimoErro: text('ultimo_erro'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    processadoEm: timestamp('processado_em', { withTimezone: true }),
  },
  (t) => [
    index('fila_espelho_tenant_status_idx').on(t.tenantId, t.status),
    index('fila_espelho_status_criado_idx').on(t.status, t.criadoEm),
  ],
);

// ───────── Suporte e feedback por empresa (protegida por FORCE RLS) ─────────
/** Identifica o chamado aberto pelo "esqueci a senha" de um ADMIN, que o dono encerra ao redefinir o acesso. */
export const ASSUNTO_ESQUECI_SENHA = 'Esqueci a senha (administrador)';

export const suporteRegistros = pgTable(
  'suporte_registros',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => empresas.id),
    autorUsuarioId: integer('autor_usuario_id').notNull(),
    tipo: varchar('tipo', { length: 20 }).notNull(),
    prioridade: varchar('prioridade', { length: 20 }).default('NORMAL').notNull(),
    status: varchar('status', { length: 20 }).default('ABERTO').notNull(),
    assunto: varchar('assunto', { length: 120 }).notNull(),
    mensagem: text('mensagem').notNull(),
    requestId: varchar('request_id', { length: 64 }),
    chaveIdempotencia: varchar('chave_idempotencia', { length: 64 }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.autorUsuarioId],
      foreignColumns: [usuarios.tenantId, usuarios.id],
      name: 'suporte_registros_tenant_autor_fk',
    }),
    uniqueIndex('suporte_chave_idempotencia_unico_idx').on(t.tenantId, t.chaveIdempotencia),
    index('suporte_registros_tenant_tipo_idx').on(t.tenantId, t.tipo, t.criadoEm),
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
