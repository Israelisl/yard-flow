import { and, eq, isNull } from 'drizzle-orm';
import { gerarSenhaTemporaria, VALIDADE_SENHA_TEMPORARIA_MS } from '../modules/auth/mfa-totp';
import { hashSenha } from '../modules/auth/senha';
import type { Database } from './db.types';
import type { Transacao } from './tenant-db.service';
import {
  ASSUNTO_ESQUECI_SENHA,
  auditoria,
  configuracoesEmpresa,
  empresas,
  filaEspelhoPlanilha,
  integracoesEspelho,
  ROTULOS_PERFIS_PADRAO,
  sessoes,
  suporteRegistros,
  usuarios,
} from './schema';

const CODIGO_EMPRESA_REGEX = /^[a-z0-9][a-z0-9-]{1,48}$/;
const EMAIL_SIMPLES_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizarCodigo(codigo: string): string {
  const norm = codigo.trim().toLowerCase();
  if (!CODIGO_EMPRESA_REGEX.test(norm)) {
    throw new Error('Código da empresa inválido (use 2 a 49 caracteres: letras minúsculas, dígitos e hífen).');
  }
  return norm;
}

function exigirMotivo(motivo: string): string {
  const limpo = motivo.trim();
  if (limpo.length < 5) {
    throw new Error('Informe um motivo com pelo menos 5 caracteres para a trilha de auditoria.');
  }
  return limpo;
}

/**
 * Cria uma nova empresa ativa e seu administrador inicial (único caminho para criar ADMIN, D14).
 * A senha temporária de 72h é retornada uma única vez e nunca gravada em claro em logs nem auditoria.
 */
export async function criarEmpresaEAdminInicial(
  db: Database,
  entrada: {
    codigo: string;
    nome: string;
    limiteUsuarios?: number;
    adminNome: string;
    adminEmail: string;
  },
) {
  const codigoNorm = normalizarCodigo(entrada.codigo);
  const nomeEmpresa = entrada.nome.trim();
  const adminNome = entrada.adminNome.trim();
  const adminEmail = entrada.adminEmail.trim().toLowerCase();

  if (nomeEmpresa.length < 2) throw new Error('Nome da empresa deve ter pelo menos 2 caracteres.');
  if (adminNome.length < 2) throw new Error('Nome do administrador deve ter pelo menos 2 caracteres.');
  if (!EMAIL_SIMPLES_REGEX.test(adminEmail)) throw new Error('E-mail do administrador inválido.');

  const senhaTemporaria = gerarSenhaTemporaria();
  const senhaHash = await hashSenha(senhaTemporaria);
  const senhaTemporariaExpiraEm = new Date(Date.now() + VALIDADE_SENHA_TEMPORARIA_MS);

  const criado = await db.transaction(async (tx) => {
    const [empresa] = await tx
      .insert(empresas)
      .values({
        codigo: codigoNorm,
        nome: nomeEmpresa,
        estado: 'ATIVA',
        limiteUsuarios: entrada.limiteUsuarios ?? 25,
      })
      .returning();

    await tx.insert(configuracoesEmpresa).values({
      tenantId: empresa.id,
      rotulosPerfis: ROTULOS_PERFIS_PADRAO,
    });

    const [admin] = await tx
      .insert(usuarios)
      .values({
        tenantId: empresa.id,
        nome: adminNome,
        email: adminEmail,
        senhaHash,
        perfil: 'ADMIN',
        ativo: true,
        trocaSenhaObrigatoria: true,
        senhaTemporariaExpiraEm,
        mfaObrigatorio: true,
      })
      .returning({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        perfil: usuarios.perfil,
      });

    await tx.insert(auditoria).values([
      {
        tenantId: empresa.id,
        autorTipo: 'DONO',
        acao: 'EMPRESA_CRIADA',
        alvoTipo: 'empresas',
        alvoId: empresa.id,
        estadoNovo: { codigo: empresa.codigo, estado: empresa.estado, limiteUsuarios: empresa.limiteUsuarios },
      },
      {
        tenantId: empresa.id,
        autorTipo: 'DONO',
        acao: 'ADMIN_INICIAL_CRIADO',
        alvoTipo: 'usuarios',
        alvoId: String(admin.id),
        estadoNovo: { perfil: 'ADMIN', mfaObrigatorio: true, trocaSenhaObrigatoria: true },
      },
    ]);

    return { empresa, admin };
  });

  return {
    ...criado,
    senhaTemporaria,
    senhaTemporariaExpiraEm: senhaTemporariaExpiraEm.toISOString(),
  };
}

/** Só ATIVA ⇄ SUSPENSA: empresa encerrada ou em exclusão não volta ao ar por este caminho. */
async function travarEmpresaNoEstado(tx: Transacao, codigo: string, estado: 'ATIVA' | 'SUSPENSA') {
  const [empresa] = await tx.select().from(empresas).where(eq(empresas.codigo, codigo)).limit(1).for('update');
  if (!empresa) throw new Error(`Empresa "${codigo}" não encontrada.`);
  if (empresa.estado !== estado) {
    throw new Error(`Empresa "${codigo}" está ${empresa.estado}; a operação exige estado ${estado}.`);
  }
  return empresa;
}

/**
 * Suspende uma empresa com confirmação explícita:
 * bloqueia login, derruba sessões abertas, pausa a fila do espelho, desativa integração e grava auditoria (D18).
 */
export async function suspenderEmpresaDono(
  db: Database,
  entrada: { codigoEmpresa: string; motivo: string; confirmacao: string },
) {
  const codigoNorm = normalizarCodigo(entrada.codigoEmpresa);
  const motivo = exigirMotivo(entrada.motivo);
  const esperado = `SUSPENDER:${codigoNorm}`;
  if (entrada.confirmacao !== esperado) {
    throw new Error(`Confirmação explícita obrigatória. Informe exatamente "${esperado}".`);
  }

  return db.transaction(async (tx) => {
    const empresa = await travarEmpresaNoEstado(tx, codigoNorm, 'ATIVA');

    const agora = new Date();
    await tx.update(empresas).set({ estado: 'SUSPENSA', atualizadoEm: agora }).where(eq(empresas.id, empresa.id));

    const sessoesRevogadas = await tx
      .update(sessoes)
      .set({ revogadaEm: agora })
      .where(and(eq(sessoes.tenantId, empresa.id), isNull(sessoes.revogadaEm)))
      .returning({ id: sessoes.id });

    const itensPausados = await tx
      .update(filaEspelhoPlanilha)
      .set({ status: 'PAUSADO_SUSPENSAO', processadoEm: agora })
      .where(and(eq(filaEspelhoPlanilha.tenantId, empresa.id), eq(filaEspelhoPlanilha.status, 'PENDENTE')))
      .returning({ id: filaEspelhoPlanilha.id });

    await tx
      .update(integracoesEspelho)
      .set({ ativo: false, atualizadoEm: agora })
      .where(eq(integracoesEspelho.tenantId, empresa.id));

    await tx.insert(auditoria).values({
      tenantId: empresa.id,
      autorTipo: 'DONO',
      acao: 'EMPRESA_SUSPENSA',
      alvoTipo: 'empresas',
      alvoId: empresa.id,
      estadoAnterior: { estado: empresa.estado },
      estadoNovo: {
        estado: 'SUSPENSA',
        sessoesRevogadas: sessoesRevogadas.length,
        itensEspelhoPausados: itensPausados.length,
      },
      motivo,
    });

    return {
      empresaId: empresa.id,
      estado: 'SUSPENSA' as const,
      sessoesRevogadas: sessoesRevogadas.length,
      itensEspelhoPausados: itensPausados.length,
    };
  });
}

export async function reativarEmpresaDono(db: Database, entrada: { codigoEmpresa: string; motivo: string }) {
  const codigoNorm = normalizarCodigo(entrada.codigoEmpresa);
  const motivo = exigirMotivo(entrada.motivo);

  return db.transaction(async (tx) => {
    const empresa = await travarEmpresaNoEstado(tx, codigoNorm, 'SUSPENSA');

    await tx.update(empresas).set({ estado: 'ATIVA', atualizadoEm: new Date() }).where(eq(empresas.id, empresa.id));

    await tx.insert(auditoria).values({
      tenantId: empresa.id,
      autorTipo: 'DONO',
      acao: 'EMPRESA_REATIVADA',
      alvoTipo: 'empresas',
      alvoId: empresa.id,
      estadoAnterior: { estado: empresa.estado },
      estadoNovo: { estado: 'ATIVA' },
      motivo,
    });

    return { empresaId: empresa.id, estado: 'ATIVA' as const };
  });
}

/**
 * Redefine a senha (e opcionalmente o MFA) de um administrador com confirmação explícita,
 * revogando todas as sessões abertas e gravando auditoria sem nunca gravar a senha temporária.
 */
export async function redefinirAdminDono(
  db: Database,
  entrada: {
    codigoEmpresa: string;
    emailAdmin: string;
    motivo: string;
    resetarMfa: boolean;
    confirmacao: string;
  },
) {
  const codigoNorm = normalizarCodigo(entrada.codigoEmpresa);
  const emailNorm = entrada.emailAdmin.trim().toLowerCase();
  const motivo = exigirMotivo(entrada.motivo);
  const esperado = `REDEFINIR_ADMIN:${codigoNorm}:${emailNorm}`;
  if (entrada.confirmacao !== esperado) {
    throw new Error(`Confirmação explícita obrigatória. Informe exatamente "${esperado}".`);
  }

  const senhaTemporaria = gerarSenhaTemporaria();
  const senhaHash = await hashSenha(senhaTemporaria);
  const senhaTemporariaExpiraEm = new Date(Date.now() + VALIDADE_SENHA_TEMPORARIA_MS);

  const resultado = await db.transaction(async (tx) => {
    const [empresa] = await tx.select().from(empresas).where(eq(empresas.codigo, codigoNorm)).limit(1);
    if (!empresa) throw new Error(`Empresa "${codigoNorm}" não encontrada.`);

    const [admin] = await tx
      .select()
      .from(usuarios)
      .where(and(eq(usuarios.tenantId, empresa.id), eq(usuarios.email, emailNorm), eq(usuarios.perfil, 'ADMIN')))
      .limit(1);
    if (!admin) throw new Error(`Administrador "${emailNorm}" não encontrado na empresa "${codigoNorm}".`);

    const agora = new Date();
    await tx
      .update(usuarios)
      .set({
        senhaHash,
        trocaSenhaObrigatoria: true,
        senhaTemporariaExpiraEm,
        mfaObrigatorio: true,
        ...(entrada.resetarMfa
          ? {
              mfaAtivo: false,
              mfaSegredo: null,
              mfaSegredoPendente: null,
              mfaUltimoPassoUsado: null,
              mfaFalhas: 0,
              mfaBloqueadoAte: null,
              mfaCodigosRecuperacao: [],
            }
          : {}),
      })
      .where(eq(usuarios.id, admin.id));

    const revogadas = await tx
      .update(sessoes)
      .set({ revogadaEm: agora })
      .where(and(eq(sessoes.tenantId, empresa.id), eq(sessoes.usuarioId, admin.id), isNull(sessoes.revogadaEm)))
      .returning({ id: sessoes.id });

    await tx
      .update(suporteRegistros)
      .set({ status: 'RESOLVIDO' })
      .where(
        and(
          eq(suporteRegistros.tenantId, empresa.id),
          eq(suporteRegistros.autorUsuarioId, admin.id),
          eq(suporteRegistros.assunto, ASSUNTO_ESQUECI_SENHA),
          eq(suporteRegistros.status, 'ABERTO'),
        ),
      );

    await tx.insert(auditoria).values({
      tenantId: empresa.id,
      autorTipo: 'DONO',
      acao: 'ADMIN_REDEFINIDO_DONO',
      alvoTipo: 'usuarios',
      alvoId: String(admin.id),
      estadoNovo: {
        trocaSenhaObrigatoria: true,
        mfaResetado: entrada.resetarMfa,
        sessoesRevogadas: revogadas.length,
      },
      motivo,
    });

    return { usuarioId: admin.id, sessoesRevogadas: revogadas.length, mfaResetado: entrada.resetarMfa };
  });

  return {
    ...resultado,
    senhaTemporaria,
    senhaTemporariaExpiraEm: senhaTemporariaExpiraEm.toISOString(),
  };
}
