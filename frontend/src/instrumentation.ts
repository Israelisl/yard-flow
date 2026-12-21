import { resolverOrigemPublica } from './lib/csrf';

export function register() {
  if (process.env.NODE_ENV !== 'production') return;
  try {
    resolverOrigemPublica();
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : String(err);
    console.error(`[boot] Falha de configuração em produção: ${mensagem}`);
    process.exit(1);
  }
}
