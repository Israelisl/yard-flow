import { ehPoli, regra, type TipoRecipiente, type Violacao } from './tipos';

/** Material que entra numa caçamba: ativo, de compradora ativa que atende o proprietário, e compatível com o tipo. */
export function violacaoDoMaterial(
  material: {
    nome: string;
    ativo: boolean;
    permitePoli: boolean;
    compradora: { nome: string; ativo: boolean; transportadoraId: number };
  },
  cacamba: { numero: string; tipoRecipiente: TipoRecipiente; proprietarioId: number },
  uso: 'usado' | 'vendido' = 'usado',
): Violacao | null {
  if (!material.ativo) {
    return regra('MATERIAL_INATIVO', `O material ${material.nome} está inativo.`);
  }
  if (!material.compradora.ativo) {
    return regra(
      'COMPRADORA_INATIVA',
      `A compradora ${material.compradora.nome}, do material ${material.nome}, está inativa.`,
    );
  }
  if (material.compradora.transportadoraId !== cacamba.proprietarioId) {
    return regra(
      'MATERIAL_DE_OUTRO_PROPRIETARIO',
      `O material ${material.nome} não pode ser ${uso} na caçamba ${cacamba.numero}: a compradora ${material.compradora.nome} não atende o proprietário dela.`,
    );
  }
  if (!material.permitePoli && ehPoli(cacamba.tipoRecipiente)) {
    return regra(
      'MATERIAL_SO_ROLL_ON',
      `O material ${material.nome} só pode ir em caçamba roll-on, e a ${cacamba.numero} é poli.`,
    );
  }
  return null;
}
