import { describe, expect, it } from 'vitest';
import {
  formatarDataSomentePtBr,
  formatarKgPtBr,
  rotuloStatusCarga,
  rotuloTipoOperacao,
} from './erros-api';

describe('erros-api helpers de formatação', () => {
  it('formata datas ISO YYYY-MM-DD para pt-BR sem deslocamento de fuso', () => {
    expect(formatarDataSomentePtBr('2026-12-21')).toBe('21/12/2026');
    expect(formatarDataSomentePtBr('2026-01-05T00:00:00Z')).toBe('05/01/2026');
  });

  it('traduz enums de situação de carga e tipo de operação para rótulos legíveis', () => {
    expect(rotuloStatusCarga('VAZIA')).toBe('Vazia');
    expect(rotuloStatusCarga('EM_ENCHIMENTO')).toBe('Em enchimento');
    expect(rotuloStatusCarga('CHEIA_P_VENDA')).toBe('Cheia p/ venda');
    expect(rotuloTipoOperacao('SAIDA_VAZIA')).toBe('Saída vazia');
    expect(rotuloTipoOperacao('RETORNO_CHEIA')).toBe('Retorno cheia');
    expect(rotuloTipoOperacao('CORRECAO_NF')).toBe('Correção de NF');
  });

  it('usa hífen simples quando peso está ausente', () => {
    expect(formatarKgPtBr(null)).toBe('-');
    expect(formatarKgPtBr(2450)).toBe('2.450,00 kg');
  });
});
