import { describe, expect, it } from 'vitest';
import { formatarPseudonimo, mascararNomeEmTexto, normalizarChaveMotorista } from './motorista-mascara.service';

describe('motorista-mascara helpers', () => {
  it('normaliza acentos, caixa e espaços extras e formata pseudônimo com 3 dígitos', () => {
    expect(normalizarChaveMotorista('  João   da Silva ')).toBe('joao da silva');
    expect(normalizarChaveMotorista('JOAO DA SILVA')).toBe('joao da silva');
    expect(formatarPseudonimo(1)).toBe('Motorista 001');
    expect(formatarPseudonimo(14)).toBe('Motorista 014');
  });

  it('mascara ocorrências do nome real em justificativa e observação ignorando acento e caixa', () => {
    expect(mascararNomeEmTexto('Entregue por João Silva no pátio', 'Joao Silva', 'Motorista 007')).toBe(
      'Entregue por Motorista 007 no patio',
    );
    expect(mascararNomeEmTexto('Sem menção ao motorista', 'Joao Silva', 'Motorista 007')).toBe(
      'Sem menção ao motorista',
    );
    expect(mascararNomeEmTexto(null, 'Joao Silva', 'Motorista 007')).toBeNull();
  });
});
