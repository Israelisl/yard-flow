import 'dotenv/config';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import type { Database } from '../db/db.module';
import * as schema from '../db/schema';

const NOME_VALIDO = /^[a-z0-9_]+_test$/;

export function urlDoBancoDeTeste(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) {
    throw new Error(
      'Defina DATABASE_URL_TEST no backend/.env, apontando para um banco só de testes ' +
        '(mesmo servidor do DATABASE_URL, mas com nome terminado em _test). ' +
        'Exemplo de nome: yard_flow_test. O banco é criado automaticamente.',
    );
  }
  const nome = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!NOME_VALIDO.test(nome)) {
    throw new Error(
      `O banco de testes "${nome}" é inválido: o nome deve terminar em _test ` +
        '(letras minúsculas, números e _), para nunca apagar dados reais.',
    );
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL === url) {
    throw new Error('DATABASE_URL_TEST não pode ser igual ao DATABASE_URL.');
  }
  return url;
}

async function criarBancoSeNaoExistir(url: string) {
  const nome = decodeURIComponent(new URL(url).pathname.slice(1)); // já validado por NOME_VALIDO
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const pool = new Pool({ connectionString: admin.toString() });
  try {
    const { rowCount } = await pool.query('SELECT 1 FROM pg_database WHERE datname = $1', [nome]);
    if (!rowCount) await pool.query(`CREATE DATABASE "${nome}"`);
  } finally {
    await pool.end();
  }
}

/** Apaga todos os dados das tabelas (e reinicia os ids). Recusa rodar fora de um banco _test. */
export async function limparBanco(pool: Pick<Pool, 'query'>) {
  const { rows } = await pool.query<{ nome: string }>('SELECT current_database() AS nome');
  if (!NOME_VALIDO.test(rows[0].nome)) {
    throw new Error(`Recusado: "${rows[0].nome}" não é um banco de testes.`);
  }
  await pool.query(
    'TRUNCATE TABLE movimentacoes, auditoria, sessoes, suporte_registros, fila_espelho_planilha, integracoes_espelho, ' +
      'motorista_pseudonimos, configuracoes_empresa, programacoes_coleta, cacambas, usuarios, tentativas_login, ' +
      'materiais, compradoras, subcontratadas, locais, transportadoras, empresas RESTART IDENTITY CASCADE',
  );
}

/** Cria o banco de testes (se preciso), aplica as migrações e devolve a conexão. */
export async function abrirBancoDeTeste() {
  const url = urlDoBancoDeTeste();
  await criarBancoSeNaoExistir(url);
  const pool = new Pool({ connectionString: url });
  const db: Database = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: resolve(process.cwd(), 'drizzle') });
  return {
    url,
    pool,
    db,
    limpar: () => limparBanco(pool),
    encerrar: () => pool.end(),
  };
}
