import { drizzle } from 'drizzle-orm/node-postgres';
import { reativarEmpresaDono } from '../provisionamento-dono';
import * as schema from '../schema';
import { executarSePrincipal, exigirArg, exigirEnv, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainReativarEmpresa(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);

  const res = await rodarComPool(url, (pool) =>
    reativarEmpresaDono(drizzle(pool, { schema }), {
      codigoEmpresa: exigirArg(argv, 'codigo'),
      motivo: exigirArg(argv, 'motivo'),
    }),
  );

  saida(`Empresa reativada: ${res.empresaId} (estado=${res.estado})`);
}

executarSePrincipal(module, () => mainReativarEmpresa());
