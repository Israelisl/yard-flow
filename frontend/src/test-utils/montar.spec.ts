import { createElement as h, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { montar } from './montar';

function Tela() {
  const [clicado, setClicado] = useState('nenhum');
  return h(
    'div',
    null,
    h('p', null, `clicado: ${clicado}`),
    h(
      'button',
      { onClick: () => setClicado('aninhado') },
      h('span', null, 'Ver ', h('b', null, 'todas')),
      ' (',
      6,
      ')',
    ),
    h('button', { onClick: () => setClicado('especial') }, ' Peso & <tara> ', false, null),
    h('span', null, 'Sem ação'),
  );
}

describe('montar: clicar pelo texto', () => {
  it('junta o texto de elementos aninhados e números', async () => {
    const tela = montar(Tela);
    await tela.clicar('Ver todas (6)');
    expect(tela.html()).toContain('clicado: aninhado');
  });

  it('compara &, < e > como aparecem na tela', async () => {
    const tela = montar(Tela);
    await tela.clicar('Peso & <tara>');
    expect(tela.html()).toContain('clicado: especial');
  });

  it('recusa texto parcial e elemento sem onClick', () => {
    const tela = montar(Tela);
    expect(() => tela.clicar('Ver todas')).toThrow('Elemento não encontrado');
    expect(() => tela.clicar('Sem ação')).toThrow('Elemento não encontrado');
  });
});
