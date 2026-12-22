import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { removerUnicodeInvisivel, SanitizarUnicodePipe } from './sanitizar-unicode.pipe';

describe('SanitizarUnicodePipe', () => {
  const pipe = new SanitizarUnicodePipe();

  it('remove caracteres invisíveis e controles BiDi de strings', () => {
    expect(removerUnicodeInvisivel('NF\u200B123\u202E456\uFEFF')).toBe('NF123456');
  });

  it('remove NUL, controles e surrogate solto, mas mantém tab, quebra de linha, acento e emoji', () => {
    expect(removerUnicodeInvisivel('a\u0000b\u0001\u000B\u001F\u007F\uD800c\uFFFF')).toBe('abc');
    expect(removerUnicodeInvisivel('ção\t1\r\n2 🚚')).toBe('ção\t1\r\n2 🚚');
  });

  it('recusa com 400 corpo aninhado demais, em vez de estourar a pilha', () => {
    const lista: unknown = JSON.parse('['.repeat(20_000) + ']'.repeat(20_000));
    const objeto: unknown = JSON.parse('{"a":'.repeat(15_000) + '1' + '}'.repeat(15_000));
    expect(() => pipe.transform(lista)).toThrow(BadRequestException);
    expect(() => pipe.transform(objeto)).toThrow(BadRequestException);
  });

  it('não deixa a chave __proto__ do corpo trocar o protótipo do objeto', () => {
    const saida = pipe.transform(JSON.parse('{"nome":"x","__proto__":{"tenantId":"outra"}}')) as { tenantId?: string };
    expect(saida.tenantId).toBeUndefined();
    expect(Object.getPrototypeOf(saida)).toBe(Object.prototype);
  });

  it('sanitiza objetos e listas recursivamente sem alterar campos de senha', () => {
    const entrada = {
      observacao: 'Carga\u200B limpa\u202E',
      lista: ['A\u200D', 'B\uFEFF'],
      senha: 'S\u200Benha123456',
      novaSenha: 'N\u200Bova1234567',
      numero: 42,
    };

    expect(pipe.transform(entrada)).toEqual({
      observacao: 'Carga limpa',
      lista: ['A', 'B'],
      senha: 'S\u200Benha123456',
      novaSenha: 'N\u200Bova1234567',
      numero: 42,
    });
  });
});
