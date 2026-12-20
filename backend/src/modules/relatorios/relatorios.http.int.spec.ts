import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarAppDeTeste } from '../../test-utils/app-teste';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { criarCenario, EMAIL_DE_TESTE, SENHA_DE_TESTE } from '../../test-utils/cenario';

describe('API de relatórios Excel (HTTP, banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let app: INestApplication;
  let base: string;
  let token: string;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    await banco.limpar();
    await criarCenario(banco.db);
    ({ app, base } = await criarAppDeTeste(banco.url));

    const r = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL_DE_TESTE, senha: SENHA_DE_TESTE }),
    });
    token = ((await r.json()) as { accessToken: string }).accessToken;
  });
  beforeEach(async () => {
    await banco.limpar();
    await criarCenario(banco.db);
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
  });

  it('recusa exportação sem autenticação (401)', async () => {
    const r = await fetch(`${base}/api/relatorios/cacambas.xlsx`);
    expect(r.status).toBe(401);
  });

  it('exporta .xlsx válido em memória e aplica rate limit restrito (429)', async () => {
    const r = await fetch(`${base}/api/relatorios/cacambas.xlsx`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('spreadsheetml.sheet');
    const bytes = Buffer.from(await r.arrayBuffer());
    expect(bytes.subarray(0, 4).toString('hex')).toBe('504b0304');

    const rMov = await fetch(`${base}/api/relatorios/movimentacoes.xlsx`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(rMov.status).toBe(200);
    expect(
      Buffer.from(await rMov.arrayBuffer())
        .subarray(0, 4)
        .toString('hex'),
    ).toBe('504b0304');

    // dispara mais requisições até atingir o limite de 10/min -> 429
    let atingiu429 = false;
    for (let i = 0; i < 12; i++) {
      const resp = await fetch(`${base}/api/relatorios/estoque-subcontratadas.xlsx`, {
        headers: { authorization: `Bearer ${token}` },
      });
      if (resp.status === 429) {
        atingiu429 = true;
        break;
      }
    }
    expect(atingiu429).toBe(true);
  });
});
