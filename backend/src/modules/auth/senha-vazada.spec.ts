import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { validarSenhaContraVazamentos, verificarSenhaVazada } from './senha';

describe('verificarSenhaVazada (k-anonymity SHA-1)', () => {
  it('envia apenas o prefixo de 5 chars com Add-Padding e detecta senha vazada', async () => {
    const senha = 'SenhaSuperVazadaExemplo2026!';
    const sha1 = createHash('sha1').update(senha, 'utf8').digest('hex').toUpperCase();
    const prefixo = sha1.slice(0, 5);
    const sufixo = sha1.slice(5);

    const fetchMock = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url;
      expect(urlStr).toBe(`https://api.pwnedpasswords.com/range/${prefixo}`);
      expect(urlStr).not.toContain(senha);
      expect(urlStr).not.toContain(sufixo);
      expect((init?.headers as Record<string, string>)['Add-Padding']).toBe('true');
      return Promise.resolve(
        new Response(`${sufixo}:42\r\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0\r\n`, { status: 200 }),
      );
    });

    const resultado = await verificarSenhaVazada(senha, { fetchFn: fetchMock });
    expect(resultado).toBe('VAZADA');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('retorna LIMPA quando o sufixo não aparece (ou só aparece com contagem 0 de padding)', async () => {
    const senha = 'SenhaUnicaSeguraNaoVazada2026!#';
    const sha1 = createHash('sha1').update(senha, 'utf8').digest('hex').toUpperCase();
    const sufixo = sha1.slice(5);

    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(`${sufixo}:0\r\nBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB:12\r\n`, { status: 200 })),
    );

    const resultado = await verificarSenhaVazada(senha, { fetchFn: fetchMock });
    expect(resultado).toBe('LIMPA');
  });

  it('retorna INDISPONIVEL em erro HTTP ou falha de rede/timeout (fail-open auditável)', async () => {
    const fetchErroHttp = vi.fn(() => Promise.resolve(new Response('erro', { status: 503 })));
    expect(await verificarSenhaVazada('SenhaQualquer123!', { fetchFn: fetchErroHttp })).toBe('INDISPONIVEL');

    const fetchTimeout = vi.fn(() => Promise.reject(new Error('timeout')));
    expect(await verificarSenhaVazada('SenhaQualquer123!', { fetchFn: fetchTimeout })).toBe('INDISPONIVEL');
  });

  it('validarSenhaContraVazamentos bloqueia vazada, permite limpa e audita quando indisponível', async () => {
    const senha = 'SenhaVazadaHelper2026!';
    const sufixo = createHash('sha1').update(senha, 'utf8').digest('hex').toUpperCase().slice(5);
    const auditar = vi.fn();

    const erroVazada = await validarSenhaContraVazamentos(senha, {
      aoIndisponivel: auditar,
      fetchFn: vi.fn(() => Promise.resolve(new Response(`${sufixo}:3`, { status: 200 }))),
    });
    expect(erroVazada).toBe('Use uma senha mais forte.');
    expect(auditar).not.toHaveBeenCalled();

    const okLimpa = await validarSenhaContraVazamentos(senha, {
      aoIndisponivel: auditar,
      fetchFn: vi.fn(() => Promise.resolve(new Response('OUTRO:1', { status: 200 }))),
    });
    expect(okLimpa).toBeNull();
    expect(auditar).not.toHaveBeenCalled();

    const okIndisp = await validarSenhaContraVazamentos(senha, {
      aoIndisponivel: auditar,
      fetchFn: vi.fn(() => Promise.resolve(new Response('down', { status: 503 }))),
    });
    expect(okIndisp).toBeNull();
    expect(auditar).toHaveBeenCalledOnce();
  });
});
