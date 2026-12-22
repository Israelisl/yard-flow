import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from './instrumentation';

describe('instrumentation boot em produção', () => {
  const envOriginal = { ...process.env };

  afterEach(() => {
    process.env = { ...envOriginal };
    vi.restoreAllMocks();
  });

  it('encerra o processo com código 1 em produção quando APP_PUBLIC_ORIGIN está ausente', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.APP_PUBLIC_ORIGIN;

    const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

    register();

    expect(erroSpy).toHaveBeenCalledWith(expect.stringContaining('APP_PUBLIC_ORIGIN'));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('encerra o processo em produção quando API_URL está ausente', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.APP_PUBLIC_ORIGIN = 'https://app.yardflow.exemplo';
    delete process.env.API_URL;

    const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

    register();

    expect(erroSpy).toHaveBeenCalledWith(expect.stringContaining('API_URL'));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('não encerra o processo em produção quando APP_PUBLIC_ORIGIN e API_URL são válidas', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.APP_PUBLIC_ORIGIN = 'https://app.yardflow.exemplo';
    process.env.API_URL = 'http://api:3000/api';

    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

    register();

    expect(exitSpy).not.toHaveBeenCalled();
  });
});
