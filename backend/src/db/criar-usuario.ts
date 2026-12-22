import { parseArgs } from 'node:util';
import { and, eq, isNull } from 'drizzle-orm';
import { db, pool } from './index';
import { auditoria, EMPRESA_DEMO_CODIGO, empresas, sessoes, usuarios } from './schema';
import { gerarSenhaTemporaria, VALIDADE_SENHA_TEMPORARIA_MS } from '../modules/auth/mfa-totp';
import { hashSenha } from '../modules/auth/senha';

const PERFIS = ['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR'] as const;
type Perfil = (typeof PERFIS)[number];

const AJUDA = `Uso:
  npm run db:criar-usuario -- --nome "Seu Nome" --email voce@exemplo.com [--empresa demo] [--perfil ADMIN]
  npm run db:criar-usuario -- --email voce@exemplo.com [--empresa demo] --redefinir     (gera nova senha temporária)`;

async function main() {
  const { values } = parseArgs({
    options: {
      nome: { type: 'string' },
      email: { type: 'string' },
      empresa: { type: 'string', default: EMPRESA_DEMO_CODIGO },
      perfil: { type: 'string', default: 'ADMIN' },
      redefinir: { type: 'boolean', default: false },
    },
  });

  const codigoEmpresa = values.empresa.trim().toLowerCase();
  const [empresa] = await db.select().from(empresas).where(eq(empresas.codigo, codigoEmpresa)).limit(1);
  if (!empresa) {
    throw new Error(`Empresa "${codigoEmpresa}" não encontrada. Rode npm run db:migrate primeiro.`);
  }

  const email = values.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`Informe um --email válido.\n\n${AJUDA}`);
  }

  const [existente] = await db
    .select()
    .from(usuarios)
    .where(and(eq(usuarios.tenantId, empresa.id), eq(usuarios.email, email)))
    .limit(1);
  const senha = gerarSenhaTemporaria();
  const credencial = {
    senhaHash: await hashSenha(senha),
    trocaSenhaObrigatoria: true,
    senhaTemporariaExpiraEm: new Date(Date.now() + VALIDADE_SENHA_TEMPORARIA_MS),
  };
  const registro = { tenantId: empresa.id, autorTipo: 'DONO', alvoTipo: 'usuarios' } as const;

  if (values.redefinir) {
    if (!existente) throw new Error(`Não existe usuário com o e-mail ${email}.`);
    await db.transaction(async (tx) => {
      await tx.update(usuarios).set(credencial).where(eq(usuarios.id, existente.id));
      await tx
        .update(sessoes)
        .set({ revogadaEm: new Date() })
        .where(and(eq(sessoes.usuarioId, existente.id), isNull(sessoes.revogadaEm)));
      await tx.insert(auditoria).values({ ...registro, acao: 'SENHA_RESETADA', alvoId: String(existente.id) });
    });
    console.log(`Senha de ${email} redefinida (os logins antigos deixam de valer).`);
    if (!existente.ativo) console.log('ATENÇÃO: este usuário está INATIVO e continuará sem conseguir entrar.');
  } else {
    if (existente) {
      throw new Error(`Já existe usuário com o e-mail ${email}. Para gerar nova senha use --redefinir.`);
    }
    const nome = values.nome?.trim();
    if (!nome) throw new Error(`Informe o --nome.\n\n${AJUDA}`);
    const perfil = values.perfil as Perfil;
    if (!PERFIS.includes(perfil)) {
      throw new Error(`--perfil deve ser um destes: ${PERFIS.join(', ')}.`);
    }
    await db.transaction(async (tx) => {
      const [novo] = await tx
        .insert(usuarios)
        .values({ tenantId: empresa.id, nome, email, perfil, ...credencial, mfaObrigatorio: perfil === 'ADMIN' })
        .returning({ id: usuarios.id });
      await tx
        .insert(auditoria)
        .values({ ...registro, acao: 'USUARIO_CRIADO', alvoId: String(novo.id), estadoNovo: { perfil } });
    });
    console.log(`Usuário criado na empresa "${empresa.codigo}": ${nome} <${email}> (${perfil}).`);
  }

  console.log('\n  Senha temporária (aparece só agora, anote):');
  console.log(`  ${senha}\n`);
  console.log('Vale por 72 horas: o sistema pede a troca no primeiro acesso.');
}

main()
  .catch((e: unknown) => {
    console.error(`\nErro: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
