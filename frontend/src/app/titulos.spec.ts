import { existsSync, globSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Metadata } from 'next';
import { expect, it, vi } from 'vitest';

vi.mock('next/font/local', () => ({ default: () => ({ variable: '' }) }));

const APP = resolve(import.meta.dirname);
const tituloDe = async (arquivo: string) =>
  existsSync(arquivo) ? ((await import(arquivo)) as { metadata?: Metadata }).metadata?.title : undefined;

it('cada página tem um título próprio na aba do navegador', async () => {
  const paginas = globSync('**/page.tsx', { cwd: APP }).filter((p) => p !== 'page.tsx');
  expect(paginas.length).toBeGreaterThan(10);
  const titulos = await Promise.all(
    paginas.map(async (p) => {
      const pasta = dirname(resolve(APP, p));
      return [p, (await tituloDe(resolve(APP, p))) ?? (await tituloDe(resolve(pasta, 'layout.tsx')))] as const;
    }),
  );
  expect(titulos.filter(([, titulo]) => !titulo).map(([p]) => p)).toEqual([]);
  expect(new Set(titulos.map(([, titulo]) => titulo)).size).toBe(titulos.length);
}, 30_000);
