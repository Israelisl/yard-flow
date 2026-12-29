import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.spec.ts', 'src/test-utils/**'],
      reporter: ['text-summary'],
      thresholds: {
        lines: 55,
        branches: 53,
        functions: 43,
        statements: 55,
        'src/lib/**': { lines: 95, branches: 90, functions: 95, statements: 95 },
        'src/app/api/**': { lines: 85, branches: 75, functions: 60, statements: 80 },
      },
    },
  },
});
