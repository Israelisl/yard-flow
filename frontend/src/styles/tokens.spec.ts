import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const css = ['tokens', 'base'].map((n) => readFileSync(resolve(import.meta.dirname, `${n}.css`), 'utf8')).join('\n');

const luminancia = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
};

it.each([
  ['claro', /^:root \{([^}]*)\}/m],
  ['escuro', /^:root\[data-theme='dark'\] \{([^}]*)\}/m],
])('o botão de perigo tem contraste de texto no tema %s', (_tema, bloco) => {
  const variaveis = bloco.exec(css)![1];
  const regra = /^\.btn-danger \{\s*background: ([^;]+);\s*color: ([^;]+);/m.exec(css)!;
  const cor = (valor: string) => {
    const nome = /^var\((--[\w-]+)\)$/.exec(valor)?.[1];
    return nome ? new RegExp(`${nome}: (#[0-9a-f]{6})`).exec(variaveis)![1] : valor;
  };
  expect(contraste(cor(regra[1]), cor(regra[2]))).toBeGreaterThanOrEqual(4.5);
});

it('botões e campos usam a fonte da página, não a do navegador', () => {
  expect(css).toMatch(/^button,\s*input,\s*select,\s*textarea \{\s*font: inherit;/m);
});
