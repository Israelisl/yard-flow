import { garantirRolesBanco } from '../roles';
import { executarSePrincipal, exigirEnv, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainRoles(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);
  const senhaRuntime = exigirEnv('SENHA_ROLE_APP', env);
  const senhaManutencao = exigirEnv('SENHA_ROLE_MANUTENCAO', env);

  await rodarComPool(url, (pool) => garantirRolesBanco(pool, senhaRuntime, senhaManutencao));
  process.stdout.write('Roles yard_flow_app e yard_flow_manutencao garantidas com sucesso.\n');
}

executarSePrincipal(module, () => mainRoles());
