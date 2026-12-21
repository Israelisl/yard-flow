import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../schema';
import { listarRegistrosSuporteDono, type PrioridadeSuporteDono, reclassificarPrioridadeDono } from '../suporte-dono';
import { executarSePrincipal, exigirArg, exigirEnv, lerArg, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainSuporteDono(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);
  const acao = lerArg(argv, 'acao') ?? 'listar';

  if (acao === 'listar') {
    const tipo = lerArg(argv, 'tipo') as 'SUPORTE' | 'FEEDBACK' | undefined;
    const itens = await rodarComPool(url, (pool) => listarRegistrosSuporteDono(drizzle(pool, { schema }), tipo));
    saida(JSON.stringify(itens, null, 2));
    return;
  }

  if (acao === 'reclassificar') {
    const atualizado = await rodarComPool(url, (pool) =>
      reclassificarPrioridadeDono(drizzle(pool, { schema }), {
        id: exigirArg(argv, 'id'),
        prioridade: exigirArg(argv, 'prioridade') as PrioridadeSuporteDono,
        motivo: exigirArg(argv, 'motivo'),
      }),
    );
    saida(`Prioridade atualizada: id=${atualizado.id}, prioridade=${atualizado.prioridade}`);
    return;
  }

  throw new Error(`Ação inválida: ${acao}. Use --acao listar ou --acao reclassificar.`);
}

executarSePrincipal(module, () => mainSuporteDono());
