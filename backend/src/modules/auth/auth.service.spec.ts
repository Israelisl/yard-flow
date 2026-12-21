import { HttpException, HttpStatus, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db/db.types';
import { EMPRESA_DEMO_ID, empresas, tentativasLogin, usuarios } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import {
  AuthService,
  chaveTentativaLogin,
  JWT_AUDIENCE,
  JWT_ISSUER,
  MSG_LOGIN_INVALIDO,
  resumoLogEmail,
  sanitizarLogTexto,
} from './auth.service';
import { compararEmTempoConstante, erroDeSenhaNova, hashSenha, impressaoDaSenha } from './senha';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres-123456';

interface MockEstado {
  empresa: { id: string; codigo: string; estado: string } | null;
  usuario: Record<string, unknown> | null;
  tentativas: Map<string, { falhas: number; bloqueadoAte: Date | null }>;
}

function criarDbFalso(opcoes: {
  empresa?: { id: string; codigo: string; estado: string } | null;
  usuario?: Record<string, unknown> | null;
}) {
  const estado: MockEstado = {
    empresa: opcoes.empresa === undefined ? { id: EMPRESA_DEMO_ID, codigo: 'demo', estado: 'ATIVA' } : opcoes.empresa,
    usuario: opcoes.usuario ?? null,
    tentativas: new Map(),
  };

  let ultimaChaveConsultada = 'default';

  const db = {
    select: () => ({
      from: (tabela: unknown) => ({
        where: () => ({
          limit: () => {
            if (tabela === empresas) return Promise.resolve(estado.empresa ? [estado.empresa] : []);
            if (tabela === usuarios) return Promise.resolve(estado.usuario ? [estado.usuario] : []);
            if (tabela === tentativasLogin) {
              const reg = estado.tentativas.get(ultimaChaveConsultada);
              return Promise.resolve(reg ? [reg] : []);
            }
            return Promise.resolve([]);
          },
        }),
      }),
    }),
    insert: (tabela: unknown) => ({
      values: (val: { chaveConta: string; falhas: number; bloqueadoAte: Date | null }) => ({
        onConflictDoUpdate: () => {
          if (tabela === tentativasLogin) {
            ultimaChaveConsultada = val.chaveConta;
            estado.tentativas.set(val.chaveConta, { falhas: val.falhas, bloqueadoAte: val.bloqueadoAte });
          }
          return Promise.resolve();
        },
      }),
    }),
    delete: () => ({
      where: () => {
        estado.tentativas.delete(ultimaChaveConsultada);
        return Promise.resolve();
      },
    }),
    execute: () => Promise.resolve(),
    transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };

  return { db: new TenantDbService(db as unknown as Database), estado };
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

  it('sanitiza texto de log e gera chave determinística isolada por empresa e e-mail', () => {
    expect(sanitizarLogTexto('10.0.0.1\r\nFAKE LOG\t!')).toBe('10.0.0.1  FAKE LOG !');
    expect(resumoLogEmail('Usuario@Exemplo.com')).toBe(resumoLogEmail('  usuario@exemplo.com  '));
    expect(resumoLogEmail('usuario@exemplo.com')).not.toContain('usuario');

    const chaveA = chaveTentativaLogin('empresa-a', 'admin@exemplo.com');
    const chaveB = chaveTentativaLogin('empresa-b', 'admin@exemplo.com');
    expect(chaveA).not.toBe(chaveB);
    expect(chaveA).toBe(chaveTentativaLogin('  EMPRESA-A ', ' ADMIN@exemplo.com '));
  });
});

describe('AuthService — hardening e multi-tenant', () => {
  it('rejeita JWT sem issuer/audience/tenantId corretos, com alg: none ou de empresa suspensa', async () => {
    const senhaHash = await hashSenha('SenhaSegura123!');
    const usuario = {
      id: 1,
      tenantId: EMPRESA_DEMO_ID,
      nome: 'Operador',
      email: 'op@exemplo.com',
      perfil: 'ADMIN',
      ativo: true,
      senhaHash,
    };
    const jwt = criarJwt();
    const { db, estado } = criarDbFalso({ usuario });
    const service = new AuthService(db, jwt);

    const tokenOutroIss = await jwt.signAsync(
      { sub: 1, tenantId: EMPRESA_DEMO_ID, perfil: 'ADMIN', sv: impressaoDaSenha(senhaHash) },
      { issuer: 'outro-sistema', audience: JWT_AUDIENCE },
    );
    await expect(service.validarToken(tokenOutroIss)).rejects.toThrow(UnauthorizedException);

    const tokenAlgNone = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(
      JSON.stringify({
        sub: 1,
        tenantId: EMPRESA_DEMO_ID,
        perfil: 'ADMIN',
        sv: impressaoDaSenha(senhaHash),
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE,
      }),
    ).toString('base64url')}.`;
    await expect(service.validarToken(tokenAlgNone)).rejects.toThrow(UnauthorizedException);

    const tokenValido = await jwt.signAsync({
      sub: 1,
      tenantId: EMPRESA_DEMO_ID,
      perfil: 'ADMIN',
      sv: impressaoDaSenha(senhaHash),
    });
    const autenticado = await service.validarToken(tokenValido);
    expect(autenticado.id).toBe(1);
    expect(autenticado.tenantId).toBe(EMPRESA_DEMO_ID);

    estado.empresa = { id: EMPRESA_DEMO_ID, codigo: 'demo', estado: 'SUSPENSA' };
    await expect(service.validarToken(tokenValido)).rejects.toThrow(UnauthorizedException);
  });

  it('retorna erro uniforme sem gravar e-mail em claro nem quebras de linha para empresa inexistente ou suspensa', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const { db: dbSemEmpresa } = criarDbFalso({ empresa: null, usuario: null });
    const serviceSemEmpresa = new AuthService(dbSemEmpresa, criarJwt());
    const emailMalicioso = 'vitima@exemplo.com\n[INFO] Login forjado';

    await expect(
      serviceSemEmpresa.login('inexistente', emailMalicioso, 'senha-errada-123', '192.0.2.1\r\nFAKE'),
    ).rejects.toThrow(MSG_LOGIN_INVALIDO);

    const { db: dbSuspensa } = criarDbFalso({
      empresa: { id: EMPRESA_DEMO_ID, codigo: 'suspensa', estado: 'SUSPENSA' },
      usuario: null,
    });
    const serviceSuspensa = new AuthService(dbSuspensa, criarJwt());
    await expect(serviceSuspensa.login('suspensa', 'op@exemplo.com', 'senha-errada-123', '192.0.2.1')).rejects.toThrow(
      MSG_LOGIN_INVALIDO,
    );

    const mensagem = String(warnSpy.mock.calls[0]?.[0] ?? '');
    expect(mensagem).not.toContain('vitima@exemplo.com');
    expect(mensagem).not.toMatch(/[\r\n]/);
    warnSpy.mockRestore();
  });

  it('bloqueia a conta com 429 após 5 falhas consecutivas mesmo mudando de IP', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { db } = criarDbFalso({ usuario: null });
    const service = new AuthService(db, criarJwt());

    for (let i = 1; i <= 5; i++) {
      await expect(service.login('demo', 'alvo@exemplo.com', 'errada-123456', `198.51.100.${i}`)).rejects.toThrow(
        UnauthorizedException,
      );
    }

    try {
      await service.login('demo', 'alvo@exemplo.com', 'errada-123456', '198.51.100.99');
      expect.unreachable('Deveria bloquear na 6ª tentativa');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
    warnSpy.mockRestore();
  });
});
