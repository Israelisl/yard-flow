import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FluxoEditorial, type EtapaFluxo } from './FluxoEditorial';

const ETAPAS_TESTE: readonly EtapaFluxo[] = [
  {
    codigo: '01',
    titulo: 'Caçamba vazia no pátio',
    resumo: 'Baia demarcada e tara padrão',
    detalhe: 'Detalhes da etapa 01.',
    registros: ['Número da caçamba e tara padrão', 'Baia de pátio'],
    imagem: '/images/fluxo-01-patio.webp',
    alt: 'Caçambas vazias no pátio',
    largura: 1600,
    altura: 1000,
  },
  {
    codigo: '02',
    titulo: 'Saída e pesagem',
    resumo: 'Vínculo e conferência na balança',
    detalhe: 'Detalhes da etapa 02.',
    registros: ['Unidade externa e motorista', 'Peso bruto e líquido'],
    imagem: '/images/fluxo-02-pesagem.webp',
    alt: 'Caminhão na balança',
    largura: 1600,
    altura: 1000,
  },
];

describe('FluxoEditorial', () => {
  it('renderiza seções por etapa com texto antes da foto no HTML e marcador ETAPA 0X / 0N', () => {
    const html = renderToStaticMarkup(createElement(FluxoEditorial, { etapas: ETAPAS_TESTE }));

    expect(html).toContain('ETAPA 01 / 02');
    expect(html).toContain('ETAPA 02 / 02');
    expect(html).toContain('Próxima etapa');
    expect(html).toContain('fluxo-secao-invertida');
    expect(html).toContain('width="1600"');
    expect(html).toContain('height="1000"');

    // No HTML, o texto da etapa 02 continua vindo antes da foto (inversão visual apenas no CSS)
    const posTexto02 = html.indexOf('Saída e pesagem');
    const posFoto02 = html.indexOf('/images/fluxo-02-pesagem.webp');
    expect(posTexto02).toBeGreaterThan(-1);
    expect(posFoto02).toBeGreaterThan(posTexto02);
  });
});
