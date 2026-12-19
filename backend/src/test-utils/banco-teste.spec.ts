import { afterEach, describe, expect, it, vi } from 'vitest';
import { limparBanco, urlDoBancoDeTeste } from './banco-teste';

const URL_REAL = 'postgresql://usuario:senha@127.0.0.1:5433/yard_flow';

describe('travas de segurança do banco de testes', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('exige DATABASE_URL_TEST', () => {
    vi.stubEnv('DATABASE_URL_TEST', '');
    expect(() => urlDoBancoDeTeste()).toThrow(/Defina DATABASE_URL_TEST/);
  });

  it('aceita um banco cujo nome termina em _test', () => {
    const url = 'postgresql://usuario:senha@127.0.0.1:5433/yard_flow_test';
    vi.stubEnv('DATABASE_URL', URL_REAL);
    vi.stubEnv('DATABASE_URL_TEST', url);
    expect(urlDoBancoDeTeste()).toBe(url);
  });

  it.each(['yard_flow', 'yard_flow_test_backup', 'YardFlow_TEST', 'test'])('recusa o nome de banco "%s"', (nome) => {
    vi.stubEnv('DATABASE_URL', URL_REAL);
    vi.stubEnv('DATABASE_URL_TEST', `postgresql://usuario:senha@127.0.0.1:5433/${nome}`);
    expect(() => urlDoBancoDeTeste()).toThrow(/deve terminar em _test/);
  });

  it('recusa quando é igual ao DATABASE_URL', () => {
    const igual = 'postgresql://usuario:senha@127.0.0.1:5433/cacambas_test';
    vi.stubEnv('DATABASE_URL', igual);
    vi.stubEnv('DATABASE_URL_TEST', igual);
    expect(() => urlDoBancoDeTeste()).toThrow(/não pode ser igual/);
  });

  it('limparBanco recusa um banco que não é de testes e não apaga nada', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ nome: 'yard_flow' }] });
    await expect(limparBanco({ query } as never)).rejects.toThrow(/não é um banco de testes/);
    expect(query).toHaveBeenCalledTimes(1); // só perguntou o nome do banco, nunca chegou no TRUNCATE
  });

  it('limparBanco apaga quando o banco é de testes', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ nome: 'yard_flow_test' }] })
      .mockResolvedValueOnce({ rows: [] });
    await limparBanco({ query } as never);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toMatch(/^TRUNCATE TABLE movimentacoes/);
  });
});
