import { describe, expect, it } from 'vitest';
import { validarDto } from '../../test-utils/validar-dto';
import { limparNome, NomeDeCadastro } from './nome';

class Obrigatorio {
  @NomeDeCadastro('nome')
  nome: string;
}

class Opcional {
  @NomeDeCadastro('nome', true)
  nome?: string;
}

describe('limparNome', () => {
  it('tira os espaços das pontas e junta os repetidos', () => {
    expect(limparNome('  Cavaco   de \t Alumínio  ')).toBe('Cavaco de Alumínio');
  });

  it('não mexe em maiúsculas nem em acentos: o nome fica como foi digitado', () => {
    expect(limparNome('CAVACO de Alumínio')).toBe('CAVACO de Alumínio');
  });

  it('devolve o que não é texto sem alterar', () => {
    expect(limparNome(123)).toBe(123);
    expect(limparNome(null)).toBeNull();
  });
});

describe('NomeDeCadastro', () => {
  it('aceita e limpa o nome', async () => {
    const { dto, erros } = await validarDto(Obrigatorio, { nome: '  Material   Novo ' });
    expect(erros).toEqual([]);
    expect(dto?.nome).toBe('Material Novo');
  });

  it.each([
    ['ausente', {}],
    ['vazio', { nome: '' }],
    ['só espaços', { nome: '   ' }],
    ['número', { nome: 12 }],
    ['longo demais', { nome: 'a'.repeat(101) }],
  ])('recusa nome %s', async (_n, corpo) => {
    expect((await validarDto(Obrigatorio, corpo)).erros.join()).toContain('nome');
  });

  it('o que não é texto recebe a mensagem de texto', async () => {
    expect((await validarDto(Obrigatorio, { nome: 12 })).erros).toContain('nome deve ser um texto');
  });

  it('aceita até 100 caracteres, contados depois de limpar', async () => {
    expect((await validarDto(Obrigatorio, { nome: 'a'.repeat(100) })).erros).toEqual([]);
    expect((await validarDto(Obrigatorio, { nome: `  ${'a'.repeat(100)}  ` })).erros).toEqual([]);
  });

  it('opcional: aceita a ausência, mas não o texto vazio', async () => {
    expect((await validarDto(Opcional, {})).erros).toEqual([]);
    expect((await validarDto(Opcional, { nome: '   ' })).erros).toEqual(['nome deve ter de 1 a 100 caracteres']);
  });
});
