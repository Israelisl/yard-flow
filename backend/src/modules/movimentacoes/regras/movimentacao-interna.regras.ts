import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';
import {
  ehPoli,
  estado,
  formatarDataHora,
  regra,
  ROTULO_FUNCAO,
  ROTULO_STATUS,
  type FuncaoLocal,
  type StatusCarga,
  type TipoRecipiente,
  type Violacao,
} from './tipos';

const FUNCOES_PERMITIDAS: Record<Exclude<StatusCarga, 'COLETADA'>, readonly FuncaoLocal[]> = {
  VAZIA: ['VAZIAS_GIRO', 'MISTO', 'FIXAS'],
  CHEIA_P_VENDA: ['CHEIAS_VENDA', 'MISTO'],
  EM_ENCHIMENTO: ['FIXAS', 'MISTO'],
};

export interface EntradaMovimentacaoInterna {
  cacamba: {
    numero: string;
    tipoRecipiente: TipoRecipiente;
    proprietarioId: number;
    statusCarga: StatusCarga;
    localAtualId: number | null;
    subcontratadaAtual: { nome: string } | null;
  };
  localDestino: {
    id: number;
    nome: string;
    funcao: FuncaoLocal;
    ativo: boolean;
  };
  material?: {
    nome: string;
    ativo: boolean;
    permitePoli: boolean;
    compradora: { nome: string; ativo: boolean; transportadoraId: number };
  } | null;
  agora: Date;
  dataHora: Date;
  dataUltimaMovimentacao: Date | null;
}

export function validarMovimentacaoInterna(e: EntradaMovimentacaoInterna): Violacao | null {
  const { cacamba, localDestino, material, agora, dataHora, dataUltimaMovimentacao } = e;

  if (cacamba.subcontratadaAtual) {
    return estado(
      'CACAMBA_NA_SUBCONTRATADA',
      `A caçamba ${cacamba.numero} está na subcontratada ${cacamba.subcontratadaAtual.nome} e não pode ser movimentada no pátio.`,
    );
  }
  if (cacamba.statusCarga === 'COLETADA') {
    return estado(
      'CACAMBA_COLETADA',
      `A caçamba ${cacamba.numero} está coletada (fora de operação) e não pode ser movimentada no pátio.`,
    );
  }
  if (cacamba.localAtualId === null) {
    return estado('CACAMBA_SEM_LOCAL', `A caçamba ${cacamba.numero} não está em um local do pátio.`);
  }

  if (!localDestino.ativo) {
    return regra('LOCAL_INATIVO', `O local ${localDestino.nome} está inativo.`);
  }
  if (localDestino.id === cacamba.localAtualId) {
    return regra('MESMO_LOCAL', `A caçamba ${cacamba.numero} já está no local ${localDestino.nome}.`);
  }

  const permitidas = FUNCOES_PERMITIDAS[cacamba.statusCarga];
  if (!permitidas.includes(localDestino.funcao)) {
    return regra(
      'LOCAL_INADEQUADO',
      `O local ${localDestino.nome} (${ROTULO_FUNCAO[localDestino.funcao]}) não recebe caçamba ${ROTULO_STATUS[cacamba.statusCarga]}.`,
    );
  }

  const iniciandoEnchimentoInterno = cacamba.statusCarga === 'VAZIA' && localDestino.funcao === 'FIXAS';
  if (iniciandoEnchimentoInterno) {
    if (!material) {
      return regra(
        'MATERIAL_OBRIGATORIO',
        'Informe o material ao enviar uma caçamba vazia para uma baia de fixas no pátio.',
      );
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
  } else if (material) {
    return regra(
      'MATERIAL_NAO_PERMITIDO',
      'Só informe material na movimentação interna ao enviar uma caçamba vazia para uma baia de fixas.',
    );
  }

  if (dataHora.getTime() > agora.getTime() + TOLERANCIA_RELOGIO_MS) {
    return regra('DATA_NO_FUTURO', 'A data e a hora da movimentação interna não podem estar no futuro.');
  }
  if (dataUltimaMovimentacao && dataHora.getTime() < dataUltimaMovimentacao.getTime()) {
    return regra(
      'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
      `A movimentação interna não pode ser anterior à última movimentação da caçamba ${cacamba.numero} (${formatarDataHora(dataUltimaMovimentacao)}).`,
    );
  }

  return null;
}
