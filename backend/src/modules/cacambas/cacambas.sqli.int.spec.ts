import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cacambas } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { criarCenario } from '../../test-utils/cenario';
import { criarTenantDbDeTeste } from '../../test-utils/servicos';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CacambasService } from './cacambas.service';

describe('CacambasService — proteção contra SQL injection (banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let service: CacambasService;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
    const tenantDb = criarTenantDbDeTeste(banco.db);
    service = new CacambasService(tenantDb, new AuditoriaService(tenantDb));
  });

  beforeEach(async () => {
    await banco.limpar();
    await criarCenario(banco.db);
  });

  afterAll(async () => {
    if (banco) await banco.encerrar();
  });

  it('trata payload DROP TABLE como texto comum e preserva a tabela cacambas', async () => {
    const antes = await service.listar({});
    expect(antes.length).toBeGreaterThan(0);

    const resultado = await service.listar({ busca: "'; DROP TABLE cacambas; --" });
    expect(resultado).toEqual([]);

    const depois = await service.listar({});
    expect(depois.length).toBe(antes.length);
  });

  it('número com muitos dígitos não derruba a listagem da empresa', async () => {
    const [exemplo] = await banco.db.select().from(cacambas).limit(1);
    const { id: _id, ...dados } = exemplo;
    const numero = '9'.repeat(50);
    await banco.db.insert(cacambas).values({ ...dados, numero });
    expect((await service.listar({})).map((c) => c.numero)).toContain(numero);
  });
});
