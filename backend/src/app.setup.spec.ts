import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarApp, configurarSwagger, deveHabilitarSwagger, parseCorsOrigins } from './app.setup';

@Controller('teste-seguranca')
class TesteSegurancaController {
  @Get('ip')
  obterIp(@Req() req: Request) {
    return { ip: req.ip };
  }

  @Post('eco')
  eco(@Body() corpo: Record<string, unknown>) {
    return { ok: true, chaves: Object.keys(corpo).length };
  }
}

describe('configurarApp — proteções HTTP', () => {
  let base: string;
  let encerrar: () => Promise<void>;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [TesteSegurancaController],
    }).compile();
    const app = modulo.createNestApplication();
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://painel.exemplo.com, https://app.exemplo.com',
      TRUST_PROXY: '1',
    };
    configurarApp(app, env);
    configurarSwagger(app, env);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    encerrar = () => app.close();
  });

  afterAll(async () => {
    await encerrar();
  });

  it('envia cabeçalhos de segurança do helmet (CSP, frame-ancestors, nosniff)', async () => {
    const res = await fetch(`${base}/api/teste-seguranca/ip`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('permite apenas origens explicitamente listadas no CORS', async () => {
    const permitida = await fetch(`${base}/api/teste-seguranca/ip`, {
      headers: { Origin: 'https://painel.exemplo.com' },
    });
    expect(permitida.headers.get('access-control-allow-origin')).toBe('https://painel.exemplo.com');

    const bloqueada = await fetch(`${base}/api/teste-seguranca/ip`, {
      headers: { Origin: 'https://malicioso.exemplo.com' },
    });
    expect(bloqueada.headers.get('access-control-allow-origin')).toBeNull();
  });

  it.each(['__proto__', 'constructor', 'prototype'])(
    'recusa a chave %s no corpo com 400, mesmo aninhada',
    async (chave) => {
      for (const corpo of [`{"${chave}":{"perfil":"ADMIN"}}`, `{"a":[{"${chave}":{"x":1}}]}`]) {
        const res = await fetch(`${base}/api/teste-seguranca/eco`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: corpo,
        });
        expect(res.status).toBe(400);
      }
    },
  );

  it('aceita as mesmas palavras como valor', async () => {
    const res = await fetch(`${base}/api/teste-seguranca/eco`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"observacao":"constructor __proto__"}',
    });
    expect(res.status).toBe(201);
  });

  it('recusa payload acima de 100kb com status 413', async () => {
    const textoGrande = 'a'.repeat(120 * 1024);
    const res = await fetch(`${base}/api/teste-seguranca/eco`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dados: textoGrande }),
    });
    expect(res.status).toBe(413);
  });

  it('respeita X-Forwarded-For quando TRUST_PROXY está ativo', async () => {
    const res = await fetch(`${base}/api/teste-seguranca/ip`, {
      headers: { 'X-Forwarded-For': '203.0.113.42' },
    });
    const body = (await res.json()) as { ip: string };
    expect(body.ip).toBe('203.0.113.42');
  });

  it('mantém /docs desabilitado em produção (404)', async () => {
    const res = await fetch(`${base}/docs`);
    expect(res.status).toBe(404);
  });
});

describe('helpers de configuração HTTP', () => {
  it('parseCorsOrigins ignora curinga * e espaços', () => {
    expect(parseCorsOrigins('*, https://a.exemplo.com, , http://localhost:3001')).toEqual([
      'https://a.exemplo.com',
      'http://localhost:3001',
    ]);
    expect(parseCorsOrigins(undefined)).toEqual([]);
  });

  it('deveHabilitarSwagger só habilita fora de produção', () => {
    expect(deveHabilitarSwagger({ NODE_ENV: 'production' })).toBe(false);
    expect(deveHabilitarSwagger({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' })).toBe(false);
    expect(deveHabilitarSwagger({ NODE_ENV: 'development' })).toBe(true);
    expect(deveHabilitarSwagger({ NODE_ENV: 'development', SWAGGER_ENABLED: 'false' })).toBe(false);
  });

  it('TRUST_PROXY=true nunca é aceito: mantém trust proxy desligado e ignora X-Forwarded-For forjado', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [TesteSegurancaController],
    }).compile();
    const app = modulo.createNestApplication();
    configurarApp(app, { NODE_ENV: 'production', TRUST_PROXY: 'true' });
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    try {
      const res = await fetch(`${url}/api/teste-seguranca/ip`, {
        headers: { 'X-Forwarded-For': '203.0.113.99' },
      });
      const body = (await res.json()) as { ip: string };
      expect(body.ip).not.toBe('203.0.113.99');
    } finally {
      await app.close();
    }
  });
});
