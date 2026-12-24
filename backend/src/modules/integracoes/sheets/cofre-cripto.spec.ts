import { describe, expect, it } from 'vitest';
import { cifrarSegredoEmpresa, decifrarSegredoEmpresa, lerChavesCofre, versaoAtualCofre } from './cofre-cripto';

const CHAVE_V1 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

describe('cofre-cripto (AES-256-GCM + AAD da empresa + IV 96 bits + key_version)', () => {
  it('cifra com IV único de 96 bits, decifra apenas para a mesma empresa e rejeita cópia de ciphertext para outra empresa', () => {
    const segredo = JSON.stringify({ webhookUrl: 'https://script.google.com/macros/s/abc/exec', segredo: 'tok-999' });
    const env1 = cifrarSegredoEmpresa(segredo, TENANT_A, CHAVE_V1, 1);
    const env2 = cifrarSegredoEmpresa(segredo, TENANT_A, CHAVE_V1, 1);

    // IV aleatório de 12 bytes (96 bits) diferente a cada cifra
    expect(Buffer.from(env1.ivBase64, 'base64')).toHaveLength(12);
    expect(env1.ivBase64).not.toBe(env2.ivBase64);
    expect(env1.credenciaisCifradas).not.toContain('tok-999');
    expect(env1.keyVersion).toBe(1);

    // Decifra corretamente para TENANT_A
    expect(decifrarSegredoEmpresa(env1, TENANT_A, { 1: CHAVE_V1 })).toBe(segredo);

    // Copiar ciphertext da empresa A para empresa B falha por divergência de AAD
    expect(() => decifrarSegredoEmpresa(env1, TENANT_B, { 1: CHAVE_V1 })).toThrow();

    // Versão de chave ausente ou chave com tamanho errado falha
    expect(() => decifrarSegredoEmpresa(env1, TENANT_A, { 2: CHAVE_V1 })).toThrow();
    expect(() => cifrarSegredoEmpresa(segredo, TENANT_A, 'curta', 1)).toThrow();

    // Texto ou tag adulterados falham
    const adulterar = (base64: string) => {
      const bytes = Buffer.from(base64, 'base64');
      bytes[0] ^= 1;
      return bytes.toString('base64');
    };
    for (const campo of ['credenciaisCifradas', 'authTagBase64'] as const) {
      const adulterado = { ...env1, [campo]: adulterar(env1[campo]) };
      expect(() => decifrarSegredoEmpresa(adulterado, TENANT_A, { 1: CHAVE_V1 })).toThrow();
    }
  });

  it('lê as chaves do ambiente sem mudar o texto delas, e a maior versão é a atual', () => {
    const V1 = 'AB'.repeat(32);
    expect(lerChavesCofre({ COFRE_CHAVE_V1: ` ${V1} `, COFRE_CHAVE_V2: '' })).toEqual({ 1: V1 });
    expect(versaoAtualCofre(lerChavesCofre({ COFRE_CHAVE_V1: V1, COFRE_CHAVE_V2: CHAVE_V1 }))).toBe(2);
    expect(versaoAtualCofre(lerChavesCofre({}))).toBe(0);
  });
});
