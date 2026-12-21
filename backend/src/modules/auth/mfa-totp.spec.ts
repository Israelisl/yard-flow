import { describe, expect, it } from 'vitest';
import { erroDeSenhaNova } from './senha';
import {
  gerarCodigoTotp,
  gerarCodigosRecuperacao,
  gerarOtpAuthUri,
  gerarSegredoTotp,
  gerarSenhaTemporaria,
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

    const { emClaro, hashes } = gerarCodigosRecuperacao(8);
    expect(emClaro).toHaveLength(8);
    expect(hashes).toHaveLength(8);
    expect(hashes[0]).toBe(hashCodigoRecuperacao(emClaro[0].toLowerCase().replace(/-/g, '')));
    expect(hashes[0]).not.toContain(emClaro[0]);
  });
});
