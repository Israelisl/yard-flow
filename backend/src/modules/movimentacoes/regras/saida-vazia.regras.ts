import {
  ehPoli,
  estado,
  formatarDataHora,
  regra,
  ROTULO_STATUS,
  type PerfilUso,
  type StatusCarga,
  type TipoRecipiente,
  type Violacao,
} from './tipos';

export const TOLERANCIA_RELOGIO_MS = 5 * 60 * 1000;

export interface EntradaSaidaVazia {
  cacamba: {
    numero: string;
    tipoRecipiente: TipoRecipiente;
    perfilUso: PerfilUso;
    statusCarga: StatusCarga;
    proprietarioId: number;
    /** Subcontratada em que ela está agora; nulo se estiver em um local do pátio. */
    subcontratadaAtual: { nome: string } | null;
  };
  subcontratada: { nome: string; ativo: boolean };
  material: {
    nome: string;
    ativo: boolean;
    permitePoli: boolean;
    compradora: { nome: string; ativo: boolean; transportadoraId: number };
  };
  agora: Date;
  dataHora: Date;
  dataUltimaMovimentacao: Date | null;
}
//validações para saída de caçambas vazias
export function validarSaidaVazia(e: EntradaSaidaVazia): Violacao | null {
  const { cacamba, subcontratada, material, agora, dataHora, dataUltimaMovimentacao } = e;

  // 1. a caçamba pode sair?
  if (cacamba.perfilUso === 'SOMENTE_FIXA') {
    return regra('CACAMBA_SOMENTE_FIXA', `A caçamba ${cacamba.numero} é somente-fixa e não sai para subcontratada.`);
  }
  if (cacamba.subcontratadaAtual) {
    return estado(
      'CACAMBA_JA_NA_SUBCONTRATADA',
      `A caçamba ${cacamba.numero} já está na subcontratada ${cacamba.subcontratadaAtual.nome}.`,
    );
  }
  if (cacamba.statusCarga !== 'VAZIA') {
    return estado(
      'CACAMBA_NAO_ESTA_VAZIA',
      `A caçamba ${cacamba.numero} não está vazia (situação atual: ${ROTULO_STATUS[cacamba.statusCarga]}).`,
    );
  }

  // 2. o destino e o material são válidos?
  if (!subcontratada.ativo) {
    return regra('SUBCONTRATADA_INATIVA', `A subcontratada ${subcontratada.nome} está inativa.`);
  }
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
      `O material ${material.nome} não pode ser usado na caçamba ${cacamba.numero}: a compradora ${material.compradora.nome} não atende o proprietário dela.`,
    );
  }
  if (!material.permitePoli && ehPoli(cacamba.tipoRecipiente)) {
    return regra(
      'MATERIAL_SO_ROLL_ON',
      `O material ${material.nome} só pode ir em caçamba roll-on, e a ${cacamba.numero} é poli.`,
    );
  }

  /* 3. a data faz sentido? */
  if (dataHora.getTime() > agora.getTime() + TOLERANCIA_RELOGIO_MS) {
    return regra('DATA_NO_FUTURO', 'A data e a hora da saída não podem estar no futuro.');
  }
  if (dataUltimaMovimentacao && dataHora.getTime() < dataUltimaMovimentacao.getTime()) {
    return regra(
      'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
      `A saída não pode ser anterior à última movimentação da caçamba ${cacamba.numero} (${formatarDataHora(dataUltimaMovimentacao)}).`,
    );
  }

  return null;
}
