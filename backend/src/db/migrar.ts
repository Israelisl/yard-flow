import { resolve } from 'node:path';
import { executarMigracoes, executarSePrincipal, exigirEnv, recusarSenhaEmArgv } from './cli/comum';

export async function mainMigrar(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);
  await executarMigracoes(url, resolve(__dirname, '../../drizzle'));
  process.stdout.write('Migrações aplicadas com sucesso.\n');
}

executarSePrincipal(module, () => mainMigrar());
