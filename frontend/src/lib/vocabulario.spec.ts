import { describe, expect, it } from 'vitest';
import {
  rotuloFuncaoLocal,
  rotuloPerfilUso,
  rotuloStatusCarga,
  rotuloTipoOperacao,
  rotuloTipoParceiro,
  rotuloTipoRecipiente,
} from './vocabulario';

describe('rótulos', () => {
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

  it('troca de fixa tem rótulo, em vez do código', () => {
    expect(rotuloTipoOperacao('TROCA_FIXA')).toBe('Troca de fixa');
  });
});
