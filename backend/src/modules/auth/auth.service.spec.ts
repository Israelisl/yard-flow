import { HttpException, HttpStatus, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db/db.module';
import { AuthService, JWT_AUDIENCE, JWT_ISSUER, resumoLogEmail, sanitizarLogTexto } from './auth.service';
import { compararEmTempoConstante, erroDeSenhaNova, hashSenha, impressaoDaSenha } from './senha';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres-123456';

function criarDbFalso(usuario: Record<string, unknown> | null) {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => Promise.resolve(usuario ? [usuario] : []),
        }),
      }),
    }),
  } as unknown as Database;
}

function criarJwt() {
  return new JwtService({
    secret: SEGREDO,
    signOptions: {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: '1h',
    },
  });
}

describe('senha e helpers de segurança', () => {
  it('exige mínimo de 12 caracteres e máximo de 72 bytes', () => {
    expect(erroDeSenhaNova('12345678901')).toContain('12');
    expect(erroDeSenhaNova('123456789012')).toBeNull();
    expect(erroDeSenhaNova('a'.repeat(73))).toContain('72 bytes');
  });

  it('compara strings em tempo constante', () => {
    expect(compararEmTempoConstante('abcdef123456', 'abcdef123456')).toBe(true);
    expect(compararEmTempoConstante('abcdef123456', 'abcdef123457')).toBe(false);
    expect(compararEmTempoConstante('curta', 'maior-que-curta')).toBe(false);
  });

  it('sanitiza texto de log removendo quebras de linha e caracteres de controle', () => {
    expect(sanitizarLogTexto('10.0.0.1\r\nFAKE LOG\t!')).toBe('10.0.0.1  FAKE LOG !');
    expect(resumoLogEmail('Usuario@Exemplo.com')).toBe(resumoLogEmail('  usuario@exemplo.com  '));
    expect(resumoLogEmail('usuario@exemplo.com')).not.toContain('usuario');
  });
});

describe('AuthService — hardening', () => {
  it('rejeita JWT sem issuer/audience corretos ou com alg: none', async () => {
    const senhaHash = await hashSenha('SenhaSegura123!');
    const usuario = { id: 1, nome: 'Operador', email: 'op@exemplo.com', perfil: 'ADMIN', ativo: true, senhaHash };
    const jwt = criarJwt();
    const service = new AuthService(criarDbFalso(usuario), jwt);

    const tokenOutroIss = await jwt.signAsync(
      { sub: 1, perfil: 'ADMIN', sv: impressaoDaSenha(senhaHash) },
      { issuer: 'outro-sistema', audience: JWT_AUDIENCE },
    );
    await expect(service.validarToken(tokenOutroIss)).rejects.toThrow(UnauthorizedException);

    const tokenAlgNone = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: 1, perfil: 'ADMIN', sv: impressaoDaSenha(senhaHash), iss: JWT_ISSUER, aud: JWT_AUDIENCE }),
    ).toString('base64url')}.`;
    await expect(service.validarToken(tokenAlgNone)).rejects.toThrow(UnauthorizedException);

    const tokenValido = await jwt.signAsync({ sub: 1, perfil: 'ADMIN', sv: impressaoDaSenha(senhaHash) });
    const autenticado = await service.validarToken(tokenValido);
    expect(autenticado.id).toBe(1);
  });

  it('não grava e-mail em claro nem quebras de linha nos logs de login recusado', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const service = new AuthService(criarDbFalso(null), criarJwt());

    const emailMalicioso = 'vitima@exemplo.com\n[INFO] Login forjado';
    await expect(service.login(emailMalicioso, 'senha-errada-123', '192.0.2.1\r\nFAKE')).rejects.toThrow(
      UnauthorizedException,
    );

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const mensagem = String(warnSpy.mock.calls[0]?.[0] ?? '');
    expect(mensagem).not.toContain('vitima@exemplo.com');
    expect(mensagem).not.toMatch(/[\r\n]/);
    warnSpy.mockRestore();
  });

  it('bloqueia a conta com 429 após 5 falhas consecutivas mesmo mudando de IP', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const service = new AuthService(criarDbFalso(null), criarJwt());

    for (let i = 1; i <= 5; i++) {
      await expect(service.login('alvo@exemplo.com', 'errada-123456', `198.51.100.${i}`)).rejects.toThrow(
        UnauthorizedException,
      );
    }

    try {
      await service.login('alvo@exemplo.com', 'errada-123456', '198.51.100.99');
      expect.unreachable('Deveria bloquear na 6ª tentativa');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
    warnSpy.mockRestore();
  });
});
