import { HttpException, HttpStatus, Logger, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db/db.types';
import { EMPRESA_DEMO_ID, empresas, sessoes, usuarios } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import type { AuditoriaService } from '../auditoria/auditoria.service';
import {
  AuthService,
  MSG_LOGIN_INVALIDO,
  MSG_SESSAO_INVALIDA,
  resumoLogEmail,
  sanitizarLogTexto,
} from './auth.service';
import { chaveTentativaLogin, dispositivoConhecido, renovarDispositivo } from './dispositivo-login';
import { compararEmTempoConstante, erroDeSenhaNova, hashSenha } from './senha';
import {
  gerarTokenSessao,
  hashTokenSessao,
  LimitadorFalhasSessaoIp,
  parseTokenSessao,
  TAMANHO_TOKEN_SESSAO,
} from './sessao-token';

interface MockEstado {
  empresa: { id: string; codigo: string; estado: string } | null;
  usuario: Record<string, unknown> | null;
  tentativas: Map<string, { falhas: number; bloqueadoAte: Date | null }>;
  consultasBanco: number;
}

function criarDbFalso(opcoes: {
  empresa?: { id: string; codigo: string; estado: string } | null;
  usuario?: Record<string, unknown> | null;
}) {
  const estado: MockEstado = {
    empresa: opcoes.empresa === undefined ? { id: EMPRESA_DEMO_ID, codigo: 'demo', estado: 'ATIVA' } : opcoes.empresa,
    usuario: opcoes.usuario ?? null,
    tentativas: new Map(),
    consultasBanco: 0,
  };

  let ultimaChaveConsultada = 'default';

  const db = {
    select: () => ({
      from: (tabela: unknown) => {
        estado.consultasBanco += 1;
        return {
          innerJoin: () => ({
            where: () => ({
              limit: () => Promise.resolve([]),
            }),
          }),
          where: () => ({
            then: (resolver: (linhas: unknown[]) => void) =>
              resolver([...estado.tentativas].filter(([, t]) => t.bloqueadoAte).map(([chave]) => ({ chave }))),
            limit: () => {
              if (tabela === empresas) return Promise.resolve(estado.empresa ? [estado.empresa] : []);
              if (tabela === usuarios) return Promise.resolve(estado.usuario ? [estado.usuario] : []);
              return Promise.resolve([]);
            },
          }),
        };
      },
    }),
    insert: (tabela: unknown) => ({
      values: (val: { chaveConta?: string }) => ({
        onConflictDoUpdate: () => ({
          returning: () => {
            ultimaChaveConsultada = val.chaveConta ?? 'default';
            const falhas = (estado.tentativas.get(ultimaChaveConsultada)?.falhas ?? 0) + 1;
            estado.tentativas.set(ultimaChaveConsultada, { falhas, bloqueadoAte: null });
            return Promise.resolve([{ falhas }]);
          },
        }),
        returning: () => {
          if (tabela === sessoes) return Promise.resolve([{ id: '33333333-3333-4333-8333-333333333333' }]);
          return Promise.resolve([]);
        },
      }),
    }),
    update: () => ({
      set: ({ bloqueadoAte }: { bloqueadoAte: Date }) => ({
        where: () => {
          estado.tentativas.get(ultimaChaveConsultada)!.bloqueadoAte = bloqueadoAte;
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

  const auditoria = { registrar: vi.fn().mockResolvedValue({ id: 'aud-1' }) } as unknown as AuditoriaService;

  return { db: new TenantDbService(db as unknown as Database), auditoria, estado };
}

describe('senha e contrato do token de sessão', () => {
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

  it('gera e valida contrato rígido de 80 chars e calcula SHA-256 diferente do token em claro', () => {
    const token = gerarTokenSessao(EMPRESA_DEMO_ID);
    expect(token).toHaveLength(TAMANHO_TOKEN_SESSAO);
    expect(parseTokenSessao(token)?.tenantId).toBe(EMPRESA_DEMO_ID);

    const hash = hashTokenSessao(token);
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(token);

    expect(parseTokenSessao('nao-e-uuid.' + 'a'.repeat(43))).toBeNull();
    expect(parseTokenSessao(`${EMPRESA_DEMO_ID}.curto`)).toBeNull();
    expect(parseTokenSessao(`${EMPRESA_DEMO_ID}.${'a'.repeat(44)}`)).toBeNull();
    expect(parseTokenSessao(`${EMPRESA_DEMO_ID}.${'a'.repeat(42)}!`)).toBeNull();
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

describe('comprovante de navegador conhecido', () => {
  const cofre = { 1: 'ab'.repeat(32) };
  const [ana, bia] = ['ana@exemplo.com', 'bia@exemplo.com'].map((e) => chaveTentativaLogin('demo', e));

  it('vale só para a conta que entrou, convive com outras no mesmo navegador e vence', () => {
    const deAna = renovarDispositivo(undefined, ana, 1_000, cofre)!;
    const deAmbas = renovarDispositivo(deAna, bia, 2_000, cofre)!;
    const id = dispositivoConhecido(deAmbas, ana, 3_000, cofre);
    expect(id).toBeTruthy();
    expect(dispositivoConhecido(deAmbas, bia, 3_000, cofre)).not.toBe(id);
    expect(dispositivoConhecido(deAna, bia, 3_000, cofre)).toBeNull();
    expect(dispositivoConhecido(deAna, ana, 181 * 86_400_000, cofre)).toBeNull();

    expect(renovarDispositivo(deAmbas, ana, 4_000, cofre)!.split('~')).toHaveLength(2);
  });

  it('na troca de chave aceita o comprovante antigo, assina com a nova e esquece o antigo quando a V1 sai', () => {
    const nova = { 2: 'cd'.repeat(32) };
    const duas = { ...cofre, ...nova };
    const antigo = renovarDispositivo(undefined, ana, 1_000, cofre)!;
    expect(dispositivoConhecido(antigo, ana, 2_000, duas)).toBeTruthy();
    expect(dispositivoConhecido(antigo, ana, 2_000, nova)).toBeNull();

    const renovado = renovarDispositivo(antigo, ana, 2_000, duas)!;
    expect(renovado.split('~')).toHaveLength(1);
    expect(dispositivoConhecido(renovado, ana, 3_000, nova)).toBeTruthy();
  });

  it('recusa comprovante alterado, de outra chave ou lixo, e limita quantos guarda', () => {
    const valido = renovarDispositivo(undefined, ana, 1_000, cofre)!;
    const [emitido, id, assinatura] = valido.split('.');
    for (const ruim of [`${emitido}x.${id}.${assinatura}`, `${emitido}.outro.${assinatura}`, 'a.b', '~~', { a: 1 }]) {
      expect(dispositivoConhecido(ruim, ana, 2_000, cofre)).toBeNull();
    }
    expect(dispositivoConhecido(valido, ana, 2_000, { 1: 'cd'.repeat(32) })).toBeNull();
    expect(dispositivoConhecido(valido, ana, 2_000, {})).toBeNull();

    let muitos = '<script>~';
    for (let i = 0; i < 30; i++) muitos = renovarDispositivo(muitos, `conta-${i}`, 1_000, cofre)!;
    expect(muitos.split('~')).toHaveLength(20);
    expect(muitos).not.toContain('<');
    expect(muitos.length).toBeLessThan(2_000);
  });
});

describe('LimitadorFalhasSessaoIp', () => {
  it('no teto de IPs descarta só o mais antigo, sem zerar os bloqueios vigentes', () => {
    const limitador = new LimitadorFalhasSessaoIp(1, 60_000);
    for (let i = 0; i <= LimitadorFalhasSessaoIp.MAXIMO_IPS; i++) limitador.registrarFalha(`ip-${i}`, 1_000);
    expect(limitador.estaBloqueado('ip-0', 1_001)).toBe(false);
    expect(limitador.estaBloqueado('ip-1', 1_001)).toBe(true);
    expect(limitador.estaBloqueado(`ip-${LimitadorFalhasSessaoIp.MAXIMO_IPS}`, 1_001)).toBe(true);
  });
});

describe('LimitadorFalhasSessaoIp — sessões conhecidas', () => {
  it('no teto esquece só a sessão usada há mais tempo', () => {
    const limitador = new LimitadorFalhasSessaoIp();
    for (let i = 0; i < LimitadorFalhasSessaoIp.MAXIMO_IPS; i++) limitador.lembrarSessao(`s-${i}`);
    limitador.lembrarSessao('s-0');
    limitador.lembrarSessao('nova');
    expect(limitador.conheceSessao('s-0')).toBe(true);
    expect(limitador.conheceSessao('s-1')).toBe(false);
    limitador.esquecerSessao('nova');
    expect(limitador.conheceSessao('nova')).toBe(false);
  });
});

describe('AuthService — hardening, parser sem banco e rate limit de 401 por IP', () => {
  it('recusa token com formato inválido com 401 sem tocar no banco e bloqueia excesso de falhas por IP', async () => {
    const { db, auditoria, estado } = criarDbFalso({});
    const limitador = new LimitadorFalhasSessaoIp(3, 60_000);
    const service = new AuthService(db, auditoria, limitador);

    await expect(service.validarToken('lixo-sem-uuid', '203.0.113.10')).rejects.toThrow(MSG_SESSAO_INVALIDA);
    await expect(service.validarToken(`${EMPRESA_DEMO_ID}.curto`, '203.0.113.10')).rejects.toThrow(MSG_SESSAO_INVALIDA);
    await expect(service.validarToken('invalido', '203.0.113.10')).rejects.toThrow(MSG_SESSAO_INVALIDA);

    // Zero consultas ao banco para tokens malformados
    expect(estado.consultasBanco).toBe(0);

    // 4ª tentativa do mesmo IP é barrada com 429 antes mesmo de consultar o banco
    try {
      await service.validarToken(gerarTokenSessao(EMPRESA_DEMO_ID), '203.0.113.10');
      expect.unreachable('Deveria retornar 429');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
    expect(estado.consultasBanco).toBe(0);
  });

  it('retorna erro uniforme sem gravar e-mail em claro nem quebras de linha para empresa inexistente ou suspensa', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const { db: dbSemEmpresa, auditoria: aud1 } = criarDbFalso({ empresa: null, usuario: null });
    const serviceSemEmpresa = new AuthService(dbSemEmpresa, aud1);
    const emailMalicioso = 'vitima@exemplo.com\n[INFO] Login forjado';

    await expect(
      serviceSemEmpresa.login('inexistente', emailMalicioso, 'senha-errada-123', '192.0.2.1\r\nFAKE'),
    ).rejects.toThrow(MSG_LOGIN_INVALIDO);

    const { db: dbSuspensa, auditoria: aud2 } = criarDbFalso({
      empresa: { id: EMPRESA_DEMO_ID, codigo: 'suspensa', estado: 'SUSPENSA' },
      usuario: null,
    });
    const serviceSuspensa = new AuthService(dbSuspensa, aud2);
    await expect(serviceSuspensa.login('suspensa', 'op@exemplo.com', 'senha-errada-123', '192.0.2.1')).rejects.toThrow(
      MSG_LOGIN_INVALIDO,
    );

    const mensagem = String(warnSpy.mock.calls[0]?.[0] ?? '');
    expect(mensagem).not.toContain('vitima@exemplo.com');
    expect(mensagem).not.toMatch(/[\r\n]/);
    warnSpy.mockRestore();
  });

  it('bloqueia a conta com 429 após 20 falhas somadas de IPs diferentes', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { db, auditoria, estado } = criarDbFalso({ usuario: null });
    const service = new AuthService(db, auditoria);

    estado.tentativas.set(chaveTentativaLogin('demo', 'alvo@exemplo.com'), { falhas: 15, bloqueadoAte: null });
    for (let i = 16; i <= 20; i++) {
      await expect(service.login('demo', 'alvo@exemplo.com', 'errada-123456', `198.51.100.${i}`)).rejects.toThrow(
        UnauthorizedException,
      );
    }

    try {
      await service.login('demo', 'alvo@exemplo.com', 'errada-123456', '198.51.100.99');
      expect.unreachable('Deveria bloquear na 21ª tentativa');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
    warnSpy.mockRestore();
  });

  it('barra com 429 a 6ª falha do mesmo IP no minuto, mesmo trocando de conta', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { db, auditoria } = criarDbFalso({ usuario: null });
    const service = new AuthService(db, auditoria);
    const status = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        service.login('demo', `alvo${i}@exemplo.com`, 'errada-123456', '198.51.100.7').then(
          () => 200,
          (e: HttpException) => e.getStatus(),
        ),
      ),
    );
    expect(status).toEqual([401, 401, 401, 401, 401, 429, 429]);
    vi.restoreAllMocks();
  });

  it('hashSenha gera hash válido e diferente da senha original', async () => {
    const hash = await hashSenha('SenhaValida12345!');
    expect(hash).not.toContain('SenhaValida12345!');
  });
});
