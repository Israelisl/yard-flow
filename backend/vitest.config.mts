import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/test-utils/**',
        'src/main.ts',
        'src/db/index.ts',
        'src/db/seed.ts',
        'src/db/import-cacambas.ts',
        'src/db/criar-usuario.ts',
      ],
      reporter: ['text-summary', 'html'],
      thresholds: {
        lines: 85,
        branches: 85,
        functions: 70,
        statements: 85,
        'src/modules/movimentacoes/regras/**': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/common/cadastro/**': { lines: 100, branches: 85, functions: 100, statements: 100 },
        'src/modules/movimentacoes/*.service.ts': { lines: 95, branches: 95, functions: 95, statements: 95 },
      },
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
