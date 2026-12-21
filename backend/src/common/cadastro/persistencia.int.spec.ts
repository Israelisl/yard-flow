import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { materiais, transportadoras } from '../../db/schema';
import { abrirBancoDeTeste } from '../../test-utils/banco-teste';
import { Cenario, criarCenario } from '../../test-utils/cenario';
import { MATERIAL, SUBCONTRATADA } from './entidades';
import { ehNomeDuplicadoNoBanco, nomeDuplicado, nomeJaUsado } from './persistencia';

describe('persistência dos cadastros (banco de testes)', () => {
  let banco: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let c: Cenario;

  beforeAll(async () => {
    banco = await abrirBancoDeTeste();
  });
  beforeEach(async () => {
    await banco.limpar();
    c = await criarCenario(banco.db);
  });
  afterAll(() => banco.encerrar());

  const coluna = { id: materiais.id, nome: materiais.nome };
  const procurar = (nome: string, ignorarId?: number) =>
    banco.db.transaction((tx) => nomeJaUsado(tx, materiais, coluna, nome, ignorarId));

  describe('chave_nome', () => {
    it('ignora maiúsculas, acentos e espaços repetidos ou nas pontas', async () => {
      const { rows } = await banco.pool.query(
        "SELECT chave_nome('  Cavaco  de ALUMÍNIO ') AS a, chave_nome('cavaco de aluminio') AS b, chave_nome('Ação ç ü ñ') AS c",
      );
      expect(rows[0]).toEqual({ a: 'cavaco de aluminio', b: 'cavaco de aluminio', c: 'acao c u n' });
    });

    it.each(['transportadoras', 'compradoras', 'materiais', 'subcontratadas', 'locais'])(
      'o banco recusa em %s um nome que só muda em acento, maiúscula ou espaço',
      async (tabela) => {
        const existente = (await banco.pool.query(`SELECT nome FROM ${tabela} LIMIT 1`)).rows[0].nome as string;
        const parecido = `  ${existente.toUpperCase().replace(' ', '   ')} `;
        const extra =
          tabela === 'compradoras'
            ? `, tenant_id, transportadora_id) VALUES ($1, $2, ${c.transportadoras.A.id})`
            : tabela === 'materiais'
              ? `, tenant_id, compradora_id) VALUES ($1, $2, ${c.compradoras.A.id})`
              : tabela === 'locais'
                ? ", tenant_id, funcao) VALUES ($1, $2, 'MISTO')"
                : ', tenant_id) VALUES ($1, $2)';
        const erro = await banco.pool
          .query(`INSERT INTO ${tabela} (nome${extra}`, [parecido, c.empresa.id])
          .catch((e: unknown) => e);
        expect(erro).toMatchObject({ code: '23505', constraint: `${tabela}_chave_nome_idx` });
      },
    );
  });

  describe('nomeJaUsado', () => {
    it('acha o nome igual a menos de acento, maiúscula e espaços, e devolve como está gravado', async () => {
      expect(await procurar('  MATERIAL   1 ')).toEqual({ nome: 'Material 1' });
      await banco.db
        .update(materiais)
        .set({ nome: 'Cavaco de Alumínio' })
        .where(eq(materiais.id, c.materiais.material3.id));
      expect(await procurar('cavaco de aluminio')).toEqual({ nome: 'Cavaco de Alumínio' });
    });

    it('não acha nome diferente', async () => {
      expect(await procurar('Material 10')).toBeUndefined();
    });

    it('ignora o próprio registro (corrigir maiúscula ou acento do próprio nome não é duplicata)', async () => {
      expect(await procurar('material 1', c.materiais.material1.id)).toBeUndefined();
      expect(await procurar('material 1', c.materiais.material3.id)).toEqual({ nome: 'Material 1' });
    });
  });

  describe('ehNomeDuplicadoNoBanco', () => {
    it('reconhece o erro do índice de nome, vindo pelo Drizzle', async () => {
      const erro = await banco.db
        .insert(materiais)
        .values({ tenantId: c.empresa.id, nome: 'MATERIAL 1', compradoraId: c.compradoras.A.id })
        .catch((e: unknown) => e);
      expect(ehNomeDuplicadoNoBanco(erro)).toBe(true);
      const exato = await banco.db
        .insert(transportadoras)
        .values({ tenantId: c.empresa.id, nome: 'Transportadora A' })
        .catch((e: unknown) => e);
      expect(ehNomeDuplicadoNoBanco(exato)).toBe(true);
    });

    it('não confunde com outro erro', async () => {
      const erro = await banco.db
        .insert(materiais)
        .values({ tenantId: c.empresa.id, nome: 'Novo', compradoraId: 99999 })
        .catch((e: unknown) => e);
      expect(ehNomeDuplicadoNoBanco(erro)).toBe(false);
      expect(ehNomeDuplicadoNoBanco(new Error('x'))).toBe(false);
      expect(ehNomeDuplicadoNoBanco(undefined)).toBe(false);
    });
  });

  it('nomeDuplicado: 409 com o nome que já existe', () => {
    const erro = nomeDuplicado(MATERIAL, 'Material 1');
    expect(erro.getStatus()).toBe(409);
    expect(erro.getResponse()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      codigo: 'NOME_JA_EXISTE',
      message: 'Já existe um material com esse nome: Material 1.',
    });
    expect(nomeDuplicado(SUBCONTRATADA, 'Sub 1').message).toBe('Já existe uma subcontratada com esse nome: Sub 1.');
  });
});
