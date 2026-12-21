import { parseArgs } from 'node:util';
import { and, eq } from 'drizzle-orm';
import { db, pool } from './index';
import { EMPRESA_DEMO_CODIGO, empresas, usuarios } from './schema';
import { gerarSenhaTemporaria, hashSenha } from '../modules/auth/senha';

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
  const senhaHash = await hashSenha(senha);

  if (values.redefinir) {
    if (!existente) throw new Error(`Não existe usuário com o e-mail ${email}.`);
    await db.update(usuarios).set({ senhaHash }).where(eq(usuarios.id, existente.id));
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
    await db.insert(usuarios).values({ tenantId: empresa.id, nome, email, perfil, senhaHash });
    console.log(`Usuário criado na empresa "${empresa.codigo}": ${nome} <${email}> (${perfil}).`);
  }

  console.log('\n  Senha temporária (aparece só agora, anote):');
  console.log(`  ${senha}\n`);
  console.log('Entre no sistema e troque-a em POST /api/auth/trocar-senha.');
}

main()
  .catch((e: unknown) => {
    console.error(`\nErro: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
