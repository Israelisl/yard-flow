import { describe, expect, it } from 'vitest';
import { montarQueryCacambas, situacaoInicial } from './filtro-cacambas';

describe('filtro de caçambas', () => {
  it('traduz a situação para o parâmetro certo da API', () => {
    expect(montarQueryCacambas({ situacao: '', onde: '', busca: '' })).toBe('');
    expect(montarQueryCacambas({ situacao: 'VAZIA', onde: '', busca: '' })).toBe('?statusCarga=VAZIA');
    expect(montarQueryCacambas({ situacao: 'BLOQUEADA', onde: '', busca: '' })).toBe('?bloqueada=true');
  });

  it('combina situação, localização e busca, escapando o texto digitado', () => {
    expect(montarQueryCacambas({ situacao: 'BLOQUEADA', onde: 'PATIO', busca: 'R&1' })).toBe(
      '?bloqueada=true&onde=PATIO&busca=R%261',
    );
  });

  it('lê a situação da URL e ignora valor desconhecido', () => {
    expect(situacaoInicial(new URLSearchParams('bloqueada=true'))).toBe('BLOQUEADA');
    expect(situacaoInicial(new URLSearchParams('statusCarga=COLETADA'))).toBe('COLETADA');
    expect(situacaoInicial(new URLSearchParams('statusCarga=OUTRA'))).toBe('');
    expect(situacaoInicial(new URLSearchParams('bloqueada=false'))).toBe('');
  });
});
