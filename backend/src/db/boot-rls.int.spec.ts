import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { abrirBancoDeTeste } from '../test-utils/banco-teste';
import { verificarRoleRuntimeNoBoot } from './db.module';
import { garantirRolesBanco, ROLE_RUNTIME, urlComoRole } from './roles';

const SENHA_RUNTIME = 'runtime_boot_rls_2026';
const SENHA_MANUT = 'manut_boot_rls_2026';

describe('Verificação de role RLS no boot (integração)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let poolRuntime: Pool;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await garantirRolesBanco(banco.pool, SENHA_RUNTIME, SENHA_MANUT);
    poolRuntime = new Pool({ connectionString: urlComoRole(banco.url, ROLE_RUNTIME, SENHA_RUNTIME) });
  });

  afterAll(async () => {
    await poolRuntime?.end();
    await banco?.encerrar();
  });

  it('permite iniciar em produção com a role yard_flow_app (sem superusuário nem BYPASSRLS)', async () => {
    const warn = vi.fn();
    await expect(verificarRoleRuntimeNoBoot(poolRuntime, true, { warn })).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('recusa iniciar em produção com superusuário sem expor a URL de conexão', async () => {
    const warn = vi.fn();
    let erro: Error | null = null;
    try {
      await verificarRoleRuntimeNoBoot(banco.pool, true, { warn });
    } catch (e) {
      erro = e as Error;
    }
    expect(erro).not.toBeNull();
    expect(erro?.message).toContain('ignora RLS');
    expect(erro?.message).not.toContain('postgres://');
    expect(erro?.message).not.toContain('postgresql://');
    expect(erro?.message).not.toContain(banco.url);
  });

  it('fora de produção registra aviso sem derrubar o boot quando conectado como superusuário', async () => {
    const warn = vi.fn();
    await expect(verificarRoleRuntimeNoBoot(banco.pool, false, { warn })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });
});
