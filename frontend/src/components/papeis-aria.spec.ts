import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

it('ninguém promete setas do teclado (tab/menu) sem implementá-las', () => {
  const src = resolve(import.meta.dirname, '..');
  const comPapel = globSync('**/*.tsx', { cwd: src }).filter((arquivo) =>
    /role="(tab|tablist|menu|menuitem)"|aria-haspopup="menu"|aria-selected/.test(
      readFileSync(resolve(src, arquivo), 'utf8'),
    ),
  );
  expect(comPapel).toEqual([]);
});
