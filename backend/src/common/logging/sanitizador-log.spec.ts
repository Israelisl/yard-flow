import { Logger, type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HttpExceptionRequestIdFilter } from './http-exception-request-id.filter';
import { executarComTenant } from '../../db/tenant-db.service';
import { executarComRequestId } from './request-context';
import {
  formatarLogEstruturado,
  RETENCAO_LOGS_OPERACIONAIS_DIAS,
  sanitizarObjetoLog,
  sanitizarTextoLog,
} from './sanitizador-log';

describe('sanitizador-log e logs estruturados', () => {
  it('remove segredos, senhas, senhas temporárias, tokens, cookies e e-mails em claro', () => {
    const jwtFalso = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjF9.assinatura-secreta-123';
    const saida = formatarLogEstruturado('warn', 'auth.falha', {
      senha: 'MinhaSenhaSuperSecreta123!',
      senhaTemporaria: 'Temp#99887766',
      token: 'tok-secreto-xyz',
      cookie: '__Host-yf_sessao=abc.123456',
      authorization: `Bearer ${jwtFalso}`,
      email: 'operador@empresa.exemplo',
      detalheLivre: `Falha para operador@empresa.exemplo com Bearer ${jwtFalso} e __Host-yf_sessao=abc123\r\nFAKE`,
    });

    expect(saida).not.toContain('MinhaSenhaSuperSecreta123!');
    expect(saida).not.toContain('Temp#99887766');
    expect(saida).not.toContain('tok-secreto-xyz');
    expect(saida).not.toContain('abc.123456');
    expect(saida).not.toContain(jwtFalso);
    expect(saida).not.toContain('operador@empresa.exemplo');
    expect(saida).not.toMatch(/[\r\n]/);

    const parsed = JSON.parse(saida) as Record<string, unknown>;
    expect(parsed.retencaoDias).toBe(RETENCAO_LOGS_OPERACIONAIS_DIAS);
    expect(parsed.retencaoDias).toBe(90);
    expect(parsed.senha).toBe('[REDIGIDO]');
    expect(parsed.senhaTemporaria).toBe('[REDIGIDO]');
    expect(parsed.token).toBe('[REDIGIDO]');
    expect(parsed.cookie).toBe('[REDIGIDO]');
    expect(parsed.email).toBe('[REDIGIDO]');
  });

  it('propaga requestId e tenantId do AsyncLocalStorage no log estruturado', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const linha = executarComRequestId('req-teste-123456', () =>
      executarComTenant(tenantId, () => formatarLogEstruturado('info', 'operacao.ok', { acao: 'TESTE' })),
    );

    const parsed = JSON.parse(linha) as Record<string, unknown>;
    expect(parsed.requestId).toBe('req-teste-123456');
    expect(parsed.tenantId).toBe(tenantId);
    expect(parsed.acao).toBe('TESTE');
  });

  it('limita profundidade, trunca textos longos e trata tipos especiais', () => {
    expect(sanitizarTextoLog('a'.repeat(400))).toHaveLength(303);
    expect(sanitizarObjetoLog(null)).toBeNull();
    const profundo = sanitizarObjetoLog({
      a: { b: { c: { d: { e: { f: 'fundo' } } } } },
      data: new Date('2026-01-01T00:00:00Z'),
    });
    expect(profundo?.data).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('HttpExceptionRequestIdFilter', () => {
  it('registra o SQL que falhou sem os valores da consulta', () => {
    const erroLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const json = vi.fn();
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: () => ({ json }) }),
        getRequest: () => ({ method: 'POST', path: '/api/x' }),
      }),
    } as unknown as ArgumentsHost;

    new HttpExceptionRequestIdFilter().catch(
      new Error('Failed query: insert into t values ($1)\nparams: Fulano Sigiloso,\noutra linha'),
      host,
    );

    const linha = String(erroLog.mock.calls[0][0]);
    erroLog.mockRestore();
    expect(linha).toContain('insert into t values ($1)');
    expect(linha).not.toMatch(/Fulano|outra linha/);
    expect(JSON.stringify(json.mock.calls)).not.toContain('Failed query');
  });
});
