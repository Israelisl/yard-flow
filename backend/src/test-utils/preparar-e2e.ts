import { abrirBancoDeTeste } from './banco-teste';

/** Deixa o banco dos testes de navegador vazio e migrado; quem recusa banco fora de `_test` é o abrirBancoDeTeste. */
async function main() {
  const banco = await abrirBancoDeTeste();
  try {
    await banco.limpar();
  } finally {
    await banco.encerrar();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
