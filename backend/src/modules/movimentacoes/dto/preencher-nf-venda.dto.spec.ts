import { describe, expect, it } from 'vitest';
import { validarDto } from '../../../test-utils/validar-dto';
import { MovimentacaoIdParamDto, PreencherNfVendaDto } from './preencher-nf-venda.dto';

const validar = (corpo: unknown) => validarDto(PreencherNfVendaDto, corpo);
const validarId = (param: unknown) => validarDto(MovimentacaoIdParamDto, param);

describe('PreencherNfVendaDto', () => {
  it.each(['98765', 'NF-2026/001', '  123.456  ', 'A'.repeat(50)])('aceita numeroNf válido: %s', async (numeroNf) => {
    const { dto, erros } = await validar({ numeroNf });
    expect(erros).toEqual([]);
    expect(dto?.numeroNf).toBe(numeroNf.trim());
  });

  it.each([
    ['ausente', {}],
    ['nulo', { numeroNf: null }],
    ['vazio', { numeroNf: '' }],
    ['só espaços', { numeroNf: '   ' }],
    ['numérico', { numeroNf: 98765 }],
    ['acima de 50 caracteres', { numeroNf: '1'.repeat(51) }],
    ['com caracteres inválidos (HTML/SQL)', { numeroNf: '<script>1</script>' }],
    ['com ponto e vírgula', { numeroNf: '123; DROP TABLE movimentacoes' }],
  ])('recusa numeroNf %s', async (_nome, corpo) => {
    const { erros } = await validar(corpo);
    expect(erros.length).toBeGreaterThan(0);
    expect(erros.join(' ')).toContain('numeroNf');
  });

  it.each([
    ['usuarioId', 99],
    ['cacambaId', 1],
    ['pesoBrutoKg', 10000],
    ['materialId', 2],
    ['nfPreenchidaEm', '2026-11-02T10:00:00Z'],
  ])('recusa campo não permitido %s (anti mass-assignment)', async (campo, valor) => {
    const { erros } = await validar({ numeroNf: '98765', [campo]: valor });
    expect(erros).toContain(`property ${campo} should not exist`);
  });
});

describe('MovimentacaoIdParamDto', () => {
  it('aceita UUID válido', async () => {
    const { erros } = await validarId({ id: '0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55' });
    expect(erros).toEqual([]);
  });

  it.each(['123', 'nao-e-uuid', '', '0b8f2c1e-6f0b-4c53-9c3e'])('recusa id inválido: %s', async (id) => {
    const { erros } = await validarId({ id });
    expect(erros.join(' ')).toContain('id');
  });
});
