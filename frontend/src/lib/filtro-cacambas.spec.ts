import { describe, expect, it } from 'vitest';
import { idDaUrl, montarQueryCacambas, situacaoInicial } from './filtro-cacambas';

describe('filtro de caçambas', () => {
  it('traduz a situação para o parâmetro certo da API', () => {
    expect(montarQueryCacambas({ situacao: '', onde: '', busca: '' })).toBe('');
    expect(montarQueryCacambas({ situacao: 'VAZIA', onde: '', busca: '' })).toBe('?statusCarga=VAZIA');
    expect(montarQueryCacambas({ situacao: 'BLOQUEADA', onde: '', busca: '' })).toBe('?bloqueada=true');
    expect(montarQueryCacambas({ situacao: 'NF_PENDENTE', onde: '', busca: '' })).toBe('?nfPendente=true');
  });

  it('separa as cheias liberadas das bloqueadas, na URL e na API', () => {
    expect(montarQueryCacambas({ situacao: 'CHEIA_LIBERADA', onde: '', busca: '' })).toBe(
      '?statusCarga=CHEIA_P_VENDA&bloqueada=false',
    );
    expect(situacaoInicial(new URLSearchParams('statusCarga=CHEIA_P_VENDA&bloqueada=false'))).toBe('CHEIA_LIBERADA');
    expect(situacaoInicial(new URLSearchParams('statusCarga=CHEIA_P_VENDA'))).toBe('CHEIA_P_VENDA');
  });

  it('filtra por unidade externa', () => {
    expect(montarQueryCacambas({ situacao: '', onde: '', busca: '', subcontratadaId: '7' })).toBe('?subcontratadaId=7');
  });

  it('filtra por material, sozinho ou junto da unidade externa', () => {
    expect(montarQueryCacambas({ situacao: '', onde: '', busca: '', materialId: '4' })).toBe('?materialId=4');
    expect(montarQueryCacambas({ situacao: '', onde: '', busca: '', subcontratadaId: '7', materialId: '4' })).toBe(
      '?subcontratadaId=7&materialId=4',
    );
  });

  it('só aceita id numérico na URL', () => {
    expect(idDaUrl(new URLSearchParams('materialId=4'), 'materialId')).toBe('4');
    expect(idDaUrl(new URLSearchParams('materialId=4x'), 'materialId')).toBe('');
    expect(idDaUrl(new URLSearchParams(), 'materialId')).toBe('');
  });

  it('combina situação, localização e busca, escapando o texto digitado', () => {
    expect(montarQueryCacambas({ situacao: 'BLOQUEADA', onde: 'PATIO', busca: 'R&1' })).toBe(
      '?bloqueada=true&onde=PATIO&busca=R%261',
    );
  });

  it('lê a situação da URL e ignora valor desconhecido', () => {
    expect(situacaoInicial(new URLSearchParams('bloqueada=true'))).toBe('BLOQUEADA');
    expect(situacaoInicial(new URLSearchParams('nfPendente=true'))).toBe('NF_PENDENTE');
    expect(situacaoInicial(new URLSearchParams('statusCarga=COLETADA'))).toBe('COLETADA');
    expect(situacaoInicial(new URLSearchParams('statusCarga=OUTRA'))).toBe('');
    expect(situacaoInicial(new URLSearchParams('bloqueada=false'))).toBe('');
  });
});
