import { drizzle } from 'drizzle-orm/node-postgres';
import { lerChavesCofre } from '../../modules/integracoes/sheets/cofre-cripto';
import { conferirCofreDono, recifrarCofreDono } from '../provisionamento-dono';
import * as schema from '../schema';
import { executarSePrincipal, exigirEnv, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainRecifrarCofre(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<void> {
  recusarSenhaEmArgv(argv);
  // erro de digitação em --conferir não pode virar uma gravação
  if (argv.some((arg) => arg !== '--conferir')) throw new Error('Parâmetro inválido: o único aceito é --conferir.');
  const url = exigirEnv('DATABASE_URL_MIGRACAO', env);
  exigirEnv('COFRE_CHAVE_V2', env);
  const chaves = lerChavesCofre(env);

  if (argv.includes('--conferir')) {
    const c = await rodarComPool(url, (pool) => conferirCofreDono(drizzle(pool, { schema }), chaves));
    saida(
      `Conferência só com a V2: total=${c.total}, na V2=${c.naVersaoAtual}, em versão antiga=${c.emVersaoAntiga}, em claro=${c.emClaro}, ilegíveis=${c.ilegiveis}`,
    );
    if (c.naVersaoAtual !== c.total) throw new Error('Ainda há segredo fora da V2: não retire a COFRE_CHAVE_V1.');
    return;
  }

  const r = await rodarComPool(url, (pool) => recifrarCofreDono(drizzle(pool, { schema }), chaves));
  saida(
    `Cofre recifrado para a V2: segredos de MFA=${r.segredosMfa}, integrações=${r.integracoes}, empresas=${r.empresas}`,
  );
}

executarSePrincipal(module, () => mainRecifrarCofre());
