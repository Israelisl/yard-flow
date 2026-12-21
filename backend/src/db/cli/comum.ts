import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

const FLAGS_SENHA_PROIBIDAS = /^(--senha|--password|--pass|--secret|-p)(?:=|$)/i;

export function recusarSenhaEmArgv(argv: readonly string[]): void {
  for (const arg of argv) {
    if (FLAGS_SENHA_PROIBIDAS.test(arg.trim())) {
      throw new Error('Senhas e segredos devem ser passados apenas por variável de ambiente, nunca em argv.');
    }
  }
}

export function lerArg(argv: readonly string[], nome: string): string | undefined {
  const prefixo = `--${nome}`;
  for (let i = 0; i < argv.length; i++) {
    const atual = argv[i];
    if (atual === prefixo) return argv[i + 1];
    if (atual.startsWith(`${prefixo}=`)) return atual.slice(prefixo.length + 1);
  }
  return undefined;
}

export function exigirArg(argv: readonly string[], nome: string): string {
  const valor = lerArg(argv, nome)?.trim();
  if (!valor) throw new Error(`Parâmetro obrigatório ausente: --${nome}`);
  return valor;
}

export function exigirEnv(nome: string, env: Record<string, string | undefined> = process.env): string {
  const valor = env[nome]?.trim();
  if (!valor) throw new Error(`Variável de ambiente obrigatória ausente: ${nome}`);
  return valor;
}

export async function rodarComPool<T>(url: string, fn: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: url });
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}

export async function executarMigracoes(
  urlMigracao: string,
  pastaMigracoes: string = resolve(__dirname, '../../../drizzle'),
): Promise<void> {
  await rodarComPool(urlMigracao, async (pool) => {
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: pastaMigracoes });
  });
}

export function executarSePrincipal(moduloAtual: NodeJS.Module, fn: () => Promise<void>): void {
  if (require.main !== moduloAtual) return;
  void fn().catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Erro: ${msg}\n`);
    process.exit(1);
  });
}
