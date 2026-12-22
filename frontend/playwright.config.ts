import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORTA_API = 3100;
const PORTA_WEB = 3101;
const ORIGEM_WEB = `http://localhost:${PORTA_WEB}`;
const BACKEND = resolve(__dirname, '../backend');

/** Mesmo servidor do DATABASE_URL_TEST, em banco próprio: os testes de integração apagam o deles. */
function urlDoBancoE2e(): string {
  const base = process.env.DATABASE_URL_TEST;
  if (!base) throw new Error('Defina DATABASE_URL_TEST no ambiente (o backend/.env não é lido aqui).');
  const url = new URL(base);
  url.pathname = '/yard_flow_e2e_test';
  return url.toString();
}

// os testes criam usuários pelo script do backend, no mesmo banco da API
process.env.E2E_DATABASE_URL ??= urlDoBancoE2e();
const banco = process.env.E2E_DATABASE_URL;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: ORIGEM_WEB,
    locale: 'pt-BR',
    // sem isto, uma ação presa consome o teste inteiro e o erro não diz qual foi
    actionTimeout: 15_000,
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'npx tsx src/test-utils/preparar-e2e.ts && npx tsx src/db/seed.ts && node dist/main.js',
      cwd: BACKEND,
      url: `http://localhost:${PORTA_API}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'test',
        PORT: String(PORTA_API),
        DATABASE_URL: banco,
        // o banco-teste recusa os dois iguais; a diferença é só o parâmetro
        DATABASE_URL_TEST: `${banco}${banco.includes('?') ? '&' : '?'}application_name=e2e`,
        CORS_ORIGINS: ORIGEM_WEB,
        COFRE_CHAVE_V1: randomBytes(32).toString('hex'),
        // vazias de propósito: o .env local não pode ligar a planilha real nos testes
        GOOGLE_APPS_SCRIPT_URL: '',
        GOOGLE_WEBHOOK_TOKEN: '',
        GOOGLE_ESPELHO_EMPRESA_ID: '',
      },
    },
    {
      command: `npx next start --port ${PORTA_WEB}`,
      url: `${ORIGEM_WEB}/login`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { API_URL: `http://localhost:${PORTA_API}/api`, APP_PUBLIC_ORIGIN: ORIGEM_WEB },
    },
  ],
});
