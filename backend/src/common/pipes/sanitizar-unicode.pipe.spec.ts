import { describe, expect, it } from 'vitest';
import { removerUnicodeInvisivel, SanitizarUnicodePipe } from './sanitizar-unicode.pipe';

describe('SanitizarUnicodePipe', () => {
  const pipe = new SanitizarUnicodePipe();

  it('remove caracteres invisíveis e controles BiDi de strings', () => {
    expect(removerUnicodeInvisivel('NF\u200B123\u202E456\uFEFF')).toBe('NF123456');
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
