import { describe, expect, it } from 'vitest';
import { formatarPseudonimo, normalizarChaveMotorista } from './motorista-mascara.service';

describe('motorista-mascara helpers', () => {
  it('normaliza acentos, caixa e espaços extras e formata pseudônimo com 3 dígitos', () => {
    expect(normalizarChaveMotorista('  João   da Silva ')).toBe('joao da silva');
    expect(normalizarChaveMotorista('JOAO DA SILVA')).toBe('joao da silva');
    expect(formatarPseudonimo(1)).toBe('Motorista 001');
    expect(formatarPseudonimo(14)).toBe('Motorista 014');
  });
});
