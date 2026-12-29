import { describe, expect, it } from 'vitest';
import { violacaoDoMaterial } from './material.regras';

const compradora = { nome: 'Compradora A', ativo: true, transportadoraId: 1 };
const material = { nome: 'Papelão', ativo: true, permitePoli: false, compradora };
const cacamba = { numero: 'R001', tipoRecipiente: 'ROLL_ON_RETA' as const, proprietarioId: 1 };
const deOutro = { ...material, compradora: { ...compradora, transportadoraId: 2 } };

describe('violacaoDoMaterial', () => {
  it('aceita material ativo, da compradora que atende o proprietário', () => {
    expect(violacaoDoMaterial(material, cacamba)).toBeNull();
  });

  it('mantém as mensagens, com "usado" por padrão e "vendido" na venda', () => {
    const mensagem = (uso: string) =>
      `O material Papelão não pode ser ${uso} na caçamba R001: a compradora Compradora A não atende o proprietário dela.`;
    expect(violacaoDoMaterial(deOutro, cacamba)?.mensagem).toBe(mensagem('usado'));
    expect(violacaoDoMaterial(deOutro, cacamba, 'vendido')?.mensagem).toBe(mensagem('vendido'));
    expect(violacaoDoMaterial({ ...material, ativo: false }, cacamba)?.mensagem).toBe(
      'O material Papelão está inativo.',
    );
  });

  it('confere na ordem: material, compradora, proprietário, tipo', () => {
    const poli = { ...cacamba, tipoRecipiente: 'POLI_CONVENCIONAL' as const };
    const codigo = (m: Partial<typeof material>, c: Partial<typeof compradora>) =>
      violacaoDoMaterial({ ...material, ...m, compradora: { ...compradora, ...c } }, poli)?.codigo;
    expect(codigo({ ativo: false }, { ativo: false, transportadoraId: 2 })).toBe('MATERIAL_INATIVO');
    expect(codigo({}, { ativo: false, transportadoraId: 2 })).toBe('COMPRADORA_INATIVA');
    expect(codigo({}, { transportadoraId: 2 })).toBe('MATERIAL_DE_OUTRO_PROPRIETARIO');
    expect(codigo({}, {})).toBe('MATERIAL_SO_ROLL_ON');
  });
});
