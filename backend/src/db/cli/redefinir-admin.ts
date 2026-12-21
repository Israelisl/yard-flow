import { drizzle } from 'drizzle-orm/node-postgres';
import { redefinirAdminDono } from '../provisionamento-dono';
import * as schema from '../schema';
import { executarSePrincipal, exigirArg, exigirEnv, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainRedefinirAdmin(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);
  const resetarMfa = argv.includes('--resetar-mfa');

  const res = await rodarComPool(url, (pool) =>
    redefinirAdminDono(drizzle(pool, { schema }), {
      codigoEmpresa: exigirArg(argv, 'codigo'),
      emailAdmin: exigirArg(argv, 'email'),
      motivo: exigirArg(argv, 'motivo'),
      confirmacao: exigirArg(argv, 'confirmacao'),
      resetarMfa,
    }),
  );

  saida(
    `Admin redefinido (usuarioId=${res.usuarioId}, sessões revogadas=${res.sessoesRevogadas}, mfaResetado=${res.mfaResetado})`,
  );
  saida(
    `Nova senha temporária (exibida uma única vez, válida até ${res.senhaTemporariaExpiraEm}): ${res.senhaTemporaria}`,
  );
}

executarSePrincipal(module, () => mainRedefinirAdmin());
