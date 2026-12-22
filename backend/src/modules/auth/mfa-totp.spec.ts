import { describe, expect, it } from 'vitest';
import { erroDeSenhaNova } from './senha';
import {
  gerarCodigoTotp,
  ehFormatoSenhaTemporaria,
  gerarCodigosRecuperacao,
  gerarOtpAuthUri,
  gerarSegredoTotp,
  gerarSenhaTemporaria,
  protegerSegredoMfa,
  revelarSegredoMfa,
  hashCodigoRecuperacao,
  verificarCodigoTotp,
} from './mfa-totp';

describe('mfa-totp e senha temporária', () => {
  it('gera e valida código TOTP na janela e recusa reuso na mesma janela (anti-replay)', () => {
    const segredo = gerarSegredoTotp();
    const agora = 1_760_000_000_000;
    const codigo = gerarCodigoTotp(segredo, agora);
    expect(codigo).toMatch(/^\d{6}$/);

    const primeiro = verificarCodigoTotp(segredo, codigo, null, agora);
    expect(primeiro.valido).toBe(true);
    if (!primeiro.valido) return;

    // Reuso do mesmo código na mesma janela de tempo é recusado
    const reuso = verificarCodigoTotp(segredo, codigo, primeiro.passo, agora);
    expect(reuso.valido).toBe(false);

    // Código inválido falha
    expect(verificarCodigoTotp(segredo, '000000', null, agora).valido).toBe(false);
    expect(verificarCodigoTotp(segredo, 'abc', null, agora).valido).toBe(false);

    const uri = gerarOtpAuthUri(segredo, 'admin@exemplo.com', 'demo');
    expect(uri).toContain(`secret=${segredo}`);
    expect(uri).toContain('issuer=YardFlow');
  });

  it('gera senha temporária forte e códigos de recuperação salvos apenas como hash', () => {
    const temp = gerarSenhaTemporaria();
    expect(erroDeSenhaNova(temp)).toBeNull();
    expect(ehFormatoSenhaTemporaria(temp)).toBe(true);
    expect(ehFormatoSenhaTemporaria('SenhaValida12345!')).toBe(false);

    const { emClaro, hashes } = gerarCodigosRecuperacao(8);
    expect(emClaro).toHaveLength(8);
    expect(hashes).toHaveLength(8);
    expect(emClaro[0]).toMatch(/^([0-9A-F]{4}-){4}[0-9A-F]{4}$/);
    expect(hashes[0]).toBe(hashCodigoRecuperacao(emClaro[0].toLowerCase().replace(/-/g, '')));
    expect(hashes[0]).not.toContain(emClaro[0]);
  });
});

describe('segredo TOTP cifrado no banco', () => {
  const chave = 'ab'.repeat(32);
  const tenant = '11111111-1111-4111-8111-111111111111';

  it('cifra, cabe na coluna e só abre para o mesmo usuário da mesma empresa', () => {
    const segredo = gerarSegredoTotp();
    const gravado = protegerSegredoMfa(segredo, tenant, 7, chave);
    expect(gravado).not.toContain(segredo);
    expect(gravado.length).toBeLessThanOrEqual(128);
    expect(revelarSegredoMfa(gravado, tenant, 7, chave)).toBe(segredo);
    expect(() => revelarSegredoMfa(gravado, tenant, 8, chave)).toThrow();
    expect(() => revelarSegredoMfa(gravado, tenant, 7, '')).toThrow();
  });

  it('lê o formato antigo em claro e, sem chave, grava como veio', () => {
    expect(revelarSegredoMfa('ABCDEFGH', tenant, 7, chave)).toBe('ABCDEFGH');
    expect(protegerSegredoMfa('ABCDEFGH', tenant, 7, '')).toBe('ABCDEFGH');
  });
});
