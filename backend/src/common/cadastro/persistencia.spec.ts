import { describe, expect, it } from 'vitest';
import { LOCAL, UNIDADE_EXTERNA } from './entidades';
import {
  ehNomeDuplicadoNoBanco,
  ehNumeroCacambaDuplicado,
  ehViolacaoFkNoBanco,
  nomeDuplicado,
  registroEmUso,
  semAlteracaoCadastro,
} from './persistencia';

describe('Helpers de persistência de cadastros', () => {
  it('detecta erro de nome duplicado, número de caçamba duplicado e violação de FK', () => {
    expect(ehNomeDuplicadoNoBanco({ cause: { code: '23505', constraint: 'locais_chave_nome_idx' } })).toBe(true);
    expect(ehNomeDuplicadoNoBanco({ cause: { code: '23505', constraint: 'locais_tenant_nome_unique' } })).toBe(true);
    expect(ehNomeDuplicadoNoBanco({ cause: { code: '23505', constraint: 'outra_constraint' } })).toBe(false);
    expect(ehNomeDuplicadoNoBanco({ cause: { code: '22P02' } })).toBe(false);
    expect(ehNomeDuplicadoNoBanco(null)).toBe(false);

    expect(ehNumeroCacambaDuplicado({ cause: { code: '23505', constraint: 'cacambas_tenant_numero_unique' } })).toBe(
      true,
    );
    expect(ehNumeroCacambaDuplicado({ cause: { code: '23505', constraint: 'outra' } })).toBe(false);

    expect(ehViolacaoFkNoBanco({ cause: { code: '23503' } })).toBe(true);
    expect(ehViolacaoFkNoBanco({ cause: { code: '23505' } })).toBe(false);
  });

  it('monta exceções de negócio concordando gênero em feminino e masculino', () => {
    const dupFem = nomeDuplicado(UNIDADE_EXTERNA, 'Unidade A');
    expect(dupFem.getStatus()).toBe(409);
    expect(dupFem.message).toContain('uma unidade externa');

    const dupMasc = nomeDuplicado(LOCAL, 'Pátio A');
    expect(dupMasc.getStatus()).toBe(409);
    expect(dupMasc.message).toContain('um local');

    const usoFem = registroEmUso(UNIDADE_EXTERNA);
    expect(usoFem.getStatus()).toBe(409);
    expect(usoFem.message).toContain('esta unidade externa');

    const usoMasc = registroEmUso(LOCAL);
    expect(usoMasc.getStatus()).toBe(409);
    expect(usoMasc.message).toContain('este local');

    expect(semAlteracaoCadastro().getStatus()).toBe(422);
  });
});
