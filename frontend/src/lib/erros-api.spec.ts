import { describe, expect, it } from 'vitest';
import {
  formatarDataSomentePtBr,
  formatarKgPtBr,
  rotuloFuncaoLocal,
  rotuloPerfilUso,
  rotuloStatusCarga,
  rotuloTipoOperacao,
  rotuloTipoParceiro,
  rotuloTipoRecipiente,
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

  it('traduz classificação de parceiro, função de local, tipo e perfil de caçamba', () => {
    expect(rotuloTipoParceiro()).toBe('Unidade externa');
    expect(rotuloTipoParceiro('UNIDADE_EXTERNA')).toBe('Unidade externa');
    expect(rotuloTipoParceiro('SUBCONTRATADA')).toBe('Subcontratada');
    expect(rotuloTipoParceiro('CLIENTE')).toBe('Cliente');
    expect(rotuloTipoParceiro('OPERACAO_EXTERNA')).toBe('Operação externa');
    expect(rotuloFuncaoLocal('VAZIAS_GIRO')).toBe('Vazias (giro)');
    expect(rotuloTipoRecipiente('ROLL_ON_RETA')).toBe('Roll-on reta');
    expect(rotuloPerfilUso('GIRO_SUBCONTRATADA')).toBe('Giro (unidade externa)');
    expect(rotuloPerfilUso('SOMENTE_FIXA')).toBe('Somente fixa');
  });

  it('usa hífen simples quando peso está ausente', () => {
    expect(formatarKgPtBr(null)).toBe('-');
    expect(formatarKgPtBr(2450)).toBe('2.450,00 kg');
  });
});
