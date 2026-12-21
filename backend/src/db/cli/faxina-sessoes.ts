import { limparSessoesAntigas } from '../faxina-sessoes';
import { executarSePrincipal, exigirEnv, lerArg, recusarSenhaEmArgv, rodarComPool } from './comum';

export async function mainFaxinaSessoes(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<void> {
  recusarSenhaEmArgv(argv);
  const url = exigirEnv('DATABASE_URL_MANUTENCAO', env);
  const dias = lerArg(argv, 'dias');
  const lote = lerArg(argv, 'lote');

  const res = await rodarComPool(url, (pool) =>
    limparSessoesAntigas(pool, {
      diasRetencao: dias ? Number(dias) : undefined,
      tamanhoLote: lote ? Number(lote) : undefined,
    }),
  );

  saida(`Faxina concluída: removidas=${res.removidas}, lotes=${res.lotes}`);
}

executarSePrincipal(module, () => mainFaxinaSessoes());
