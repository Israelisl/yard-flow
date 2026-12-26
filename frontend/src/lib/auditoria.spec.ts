import { describe, expect, it } from 'vitest';
import { detalhesDaMudanca, rotuloAcao, rotuloAlvo } from './auditoria';

describe('auditoria', () => {
  it('mostra antes e depois só no que mudou', () => {
    expect(
      detalhesDaMudanca(
        { ativo: true, perfil: 'LOGISTICA', local: null },
        { ativo: false, perfil: 'LOGISTICA', nf: '12' },
      ),
    ).toEqual([
      { campo: 'ativo', valor: 'sim → não' },
      { campo: 'perfil', valor: 'LOGISTICA' },
      { campo: 'local', valor: '-' },
      { campo: 'nf', valor: '12' },
    ]);
    expect(detalhesDaMudanca(null, null)).toEqual([]);
    expect(detalhesDaMudanca(null, { camposAlterados: ['nome'] })).toEqual([
      { campo: 'camposAlterados', valor: '["nome"]' },
    ]);
  });

  it('mostra o código de uma ação ou de um registro que ainda não tem rótulo', () => {
    expect(rotuloAcao('SENHA_RESETADA')).toBe('Senha resetada');
    expect(rotuloAcao('ACAO_NOVA')).toBe('ACAO_NOVA');
    expect(rotuloAlvo('tabela_nova')).toBe('tabela_nova');
  });
});
