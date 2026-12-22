import { describe, expect, it } from 'vitest';
import { criarMascaradorDeNomes, formatarPseudonimo, normalizarChaveMotorista } from './motorista-mascara.service';

describe('motorista-mascara helpers', () => {
  it('normaliza acentos, caixa e espaços extras e formata pseudônimo com 3 dígitos', () => {
    expect(normalizarChaveMotorista('  João   da Silva ')).toBe('joao da silva');
    expect(normalizarChaveMotorista('JOAO DA SILVA')).toBe('joao da silva');
    expect(formatarPseudonimo(1)).toBe('Motorista 001');
    expect(formatarPseudonimo(14)).toBe('Motorista 014');
  });

  it('mascara nomes em texto livre ignorando acento e caixa, sem tocar em outras palavras', () => {
    const mascarar = criarMascaradorDeNomes(
      new Map([
        ['ana', 'Motorista 001'],
        ['joao silva', 'Motorista 007'],
        ['joao', 'Motorista 008'],
      ]),
    );
    expect(mascarar('Entregue por João  SILVA no pátio')).toBe('Entregue por Motorista 007 no patio');
    expect(mascarar('João e Ana, na outra semana')).toBe('Motorista 008 e Motorista 001, na outra semana');
    expect(mascarar('Sem menção ao motorista')).toBe('Sem menção ao motorista');
    expect(mascarar(null)).toBeNull();
    expect(criarMascaradorDeNomes(new Map())('Texto livre')).toBe('Texto livre');
  });

  it('mascara também o primeiro nome sozinho, sem apontar a pessoa quando há dois iguais', () => {
    const mascarar = criarMascaradorDeNomes(
      new Map([
        ['carlos ferro', 'Motorista 001'],
        ['pedro alves', 'Motorista 002'],
        ['pedro souza', 'Motorista 003'],
        ['motorista reserva', 'Motorista 004'],
      ]),
    );
    expect(mascarar('Carlos atrasou, Pedro cobriu')).toBe('Motorista 001 atrasou, Motorista cobriu');
    expect(mascarar('Carga de ferro; o motorista esperou')).toBe('Carga de ferro; o motorista esperou');
    expect(mascarar('Ferro atrasou, alves cobriu')).toBe('Motorista 001 atrasou, Motorista 002 cobriu');
    expect(mascarar('Usada a caçamba reserva')).toBe('Usada a caçamba reserva');
  });

  it('mascara apelido cadastrado e não aponta a pessoa quando ele é de dois', () => {
    const mascarar = criarMascaradorDeNomes(
      new Map([
        ['carlos pereira', 'Motorista 001'],
        ['pedro alves', 'Motorista 002'],
      ]),
      new Map([
        ['Motorista 001', ['Baixinho', 'Alemão']],
        ['Motorista 002', ['alemao', 'Zé do Pátio']],
      ]),
    );
    expect(mascarar('baixinho saiu; ALEMÃO ficou; Zé do  Pátio voltou')).toBe(
      'Motorista 001 saiu; Motorista ficou; Motorista 002 voltou',
    );
  });
});
