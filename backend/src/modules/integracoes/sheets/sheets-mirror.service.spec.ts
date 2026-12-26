import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { executarComTenant } from '../../../db/tenant-db.service';
import { SheetsMirrorService, type EventoMovimentacaoSheets } from './sheets-mirror.service';
import { validarTokenWebhook, validarUrlAppsScript } from './sheets-url';

const URL_VALIDA = 'https://script.google.com/macros/s/AKfycb123456/exec';
const TOKEN = 'segredo-webhook-teste-32-caracteres';

const EMPRESA = '33333333-3333-4333-8333-333333333333';
const CONFIG_COMPLETA = {
  GOOGLE_APPS_SCRIPT_URL: URL_VALIDA,
  GOOGLE_WEBHOOK_TOKEN: TOKEN,
  GOOGLE_ESPELHO_EMPRESA_ID: EMPRESA,
};
const naEmpresa = <T>(fn: () => T) => executarComTenant(EMPRESA, fn);

const eventoBase = (id = '11111111-1111-4111-8111-111111111111'): EventoMovimentacaoSheets => ({
  id,
  tipoOperacao: 'SAIDA_VAZIA',
  dataHora: new Date('2026-12-20T12:00:00Z'),
  cacamba: { id: 1, numero: 'R001' },
  localOrigem: { id: 1, nome: 'Pátio Vazias' },
  subcontratada: { id: 1, nome: 'Subcontratada 1' },
  material: { id: 1, nome: 'Material 1' },
});

const criarConfig = (valores: Record<string, string | undefined>) =>
  ({ get: (chave: string) => valores[chave] }) as unknown as ConfigService;

describe('defesa SSRF e token do webhook Google Sheets', () => {
  it.each([
    'http://127.0.0.1/macros/s/1/exec',
    'http://169.254.169.254/latest/meta-data',
    'https://169.254.169.254/macros/s/1/exec',
    'http://script.google.com/macros/s/1/exec',
    'https://script.google.com.evil.com/macros/s/1/exec',
    'https://script.google.com:8443/macros/s/1/exec',
    'https://user:pass@script.google.com/macros/s/1/exec',
    'https://script.google.com/outro-caminho',
    'nao-e-url',
  ])('recusa URL perigosa ou inválida: %s', (url) => {
    expect(() => validarUrlAppsScript(url)).toThrow();
  });

  it('aceita URL oficial https://script.google.com/macros/s/...', () => {
    expect(validarUrlAppsScript(URL_VALIDA).hostname).toBe('script.google.com');
  });

  it('valida token em tempo constante', () => {
    expect(validarTokenWebhook(TOKEN, TOKEN)).toBe(true);
    expect(validarTokenWebhook('outro-token', TOKEN)).toBe(false);
    expect(validarTokenWebhook(undefined, TOKEN)).toBe(false);
  });
});

describe('SheetsMirrorService', () => {
  it('envia token apenas no header (nunca na query string) e aplica idempotência', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const service = new SheetsMirrorService(criarConfig(CONFIG_COMPLETA), {
      fetchImpl: fetchMock as unknown as typeof fetch,
      backoffBaseMs: 0,
    });

    const ev = eventoBase();
    expect(await naEmpresa(() => service.espelhar(ev))).toBe('ENVIADO');
    expect(await naEmpresa(() => service.espelhar(ev))).toBe('DUPLICADO');
    const comNf = { ...ev, numeroNf: '123', nfPreenchidaEm: new Date() };
    expect(await naEmpresa(() => service.espelhar(comNf))).toBe('ENVIADO');
    expect(await naEmpresa(() => service.espelhar(comNf))).toBe('DUPLICADO');
    const nfCorrigida = { ...comNf, numeroNf: '321', nfPreenchidaEm: new Date(comNf.nfPreenchidaEm.getTime() + 1) };
    expect(await naEmpresa(() => service.espelhar(nfCorrigida))).toBe('ENVIADO');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [urlChamada, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(urlChamada).toBe(URL_VALIDA);
    expect(urlChamada).not.toContain(TOKEN);
    expect(init.redirect).toBe('manual');
    expect(init.headers).toMatchObject({
      'x-webhook-token': TOKEN,
      'idempotency-key': ev.id,
    });
  });

  it('trata timeout/falha com retry limitado e abre circuit breaker sem lançar exceção em espelharAsync', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('timeout simulado'));
    const service = new SheetsMirrorService(criarConfig(CONFIG_COMPLETA), {
      fetchImpl: fetchMock as unknown as typeof fetch,
      maxTentativas: 2,
      backoffBaseMs: 0,
      limiteFalhasCircuito: 2,
      cooldownCircuitoMs: 60_000,
    });

    const t0 = 1_000_000;
    expect(await naEmpresa(() => service.espelhar(eventoBase('id-1'), t0))).toBe('FALHOU');
    expect(await naEmpresa(() => service.espelhar(eventoBase('id-2'), t0 + 10))).toBe('FALHOU');
    // circuito aberto: nem chama fetch
    const chamadasAntes = fetchMock.mock.calls.length;
    expect(await naEmpresa(() => service.espelhar(eventoBase('id-3'), t0 + 20))).toBe('CIRCUITO_ABERTO');
    expect(fetchMock.mock.calls.length).toBe(chamadasAntes);

    // espelharAsync não propaga erro para a operação principal
    expect(() => service.espelharAsync(eventoBase('id-4'))).not.toThrow();
  });

  it('nunca envia evento de outra empresa, nem sem empresa no contexto, para a planilha configurada', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const service = new SheetsMirrorService(criarConfig(CONFIG_COMPLETA), {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const outra = '44444444-4444-4444-8444-444444444444';
    expect(await executarComTenant(outra, () => service.espelhar(eventoBase()))).toBe('IGNORADO');
    expect(await service.espelhar(eventoBase())).toBe('IGNORADO');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignora silenciosamente quando integração não está configurada', async () => {
    const service = new SheetsMirrorService(criarConfig({}));
    expect(await naEmpresa(() => service.espelhar(eventoBase()))).toBe('IGNORADO');
  });
});
