import { drizzle } from 'drizzle-orm/node-postgres';
import { criarEmpresaEAdminInicial } from '../provisionamento-dono';
import * as schema from '../schema';
import { executarSePrincipal, exigirArg, exigirEnv, lerArg, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainProvisionarEmpresa(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);
  const limiteStr = lerArg(argv, 'limite-usuarios');

  const resultado = await rodarComPool(url, (pool) =>
    criarEmpresaEAdminInicial(drizzle(pool, { schema }), {
      codigo: exigirArg(argv, 'codigo'),
      nome: exigirArg(argv, 'nome'),
      adminNome: exigirArg(argv, 'admin-nome'),
      adminEmail: exigirArg(argv, 'admin-email'),
      limiteUsuarios: limiteStr ? Number(limiteStr) : undefined,
    }),
  );

  saida(`Empresa criada: ${resultado.empresa.codigo} (id=${resultado.empresa.id})`);
  saida(`Admin inicial: ${resultado.admin.email} (troca de senha e MFA obrigatórios no primeiro acesso)`);
  saida(
    `Senha temporária (exibida uma única vez, válida até ${resultado.senhaTemporariaExpiraEm}): ${resultado.senhaTemporaria}`,
  );
}

executarSePrincipal(module, () => mainProvisionarEmpresa());
