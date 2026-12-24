import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SecaoChatConsulta } from './SecaoChatConsulta';

describe('SecaoChatConsulta', () => {
  it('renderiza explicação, diálogo de demonstração e print com dimensões e alt', () => {
    const html = renderToStaticMarkup(createElement(SecaoChatConsulta));

    expect(html).toContain('Pergunte ao sistema e receba a resposta pronta');
    expect(html).toContain('Quais caçambas estão bloqueadas por divergência de NF?');
    expect(html).toContain('/images/print-chat-consulta.webp');
    expect(html).toContain('width="1024"');
    expect(html).toContain('height="696"');
    expect(html).toContain('alt="');
  });
});
