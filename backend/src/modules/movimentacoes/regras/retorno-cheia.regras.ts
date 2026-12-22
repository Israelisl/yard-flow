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

export interface MaterialDoRetorno {
  id: number;
  nome: string;
  ativo: boolean;
  permitePoli: boolean;
  compradora: { nome: string; ativo: boolean; transportadoraId: number };
}

export interface LocalDoRetorno {
  id: number;
  nome: string;
  ativo: boolean;
  funcao: FuncaoLocal;
}

export interface EntradaRetornoCheia {
  cacamba: {
    numero: string;
    tipoRecipiente: TipoRecipiente;
    statusCarga: StatusCarga;
    proprietarioId: number;
    subcontratadaAtual: { nome: string } | null;
    materialAtual: { id: number; nome: string } | null;
  };
  material: MaterialDoRetorno | null;
  pesagem: { pesoBrutoKg: number; taraKg: number; pesoNfKg: number };
  justificativa: string | null;
  local: {
    informado: LocalDoRetorno | null;
    mistosAtivos: LocalDoRetorno[];
  };
  /** Nula quando a empresa desligou a comparação de peso: a divergência é gravada, mas não bloqueia. */
  toleranciaPercent: number | null;
  agora: Date;
  dataHora: Date;
  dataUltimaMovimentacao: Date | null;
}

export interface AvisoRetorno {
  codigo: string;
  mensagem: string;
}

export interface ResultadoRetornoCheia {
  pesoLiquidoKg: number;
  divergenciaPercentual: number;
  bloqueada: boolean;
  materialId: number;
  localDestinoId: number;
  avisos: AvisoRetorno[];
}

export type AvaliacaoRetornoCheia =
  { violacao: Violacao; resultado?: undefined } | { violacao?: undefined; resultado: ResultadoRetornoCheia };

export const centesimos = (valor: number) => Math.round(valor * 100);
export const formatar = (valor: number, casas: number) =>
  valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

export function calcularPesagem(p: {
  pesoBrutoKg: number;
  taraKg: number;
  pesoNfKg: number;
  toleranciaPercent: number | null;
}) {
  const nf = centesimos(p.pesoNfKg);
  if (nf <= 0) throw new Error('O peso da NF precisa ser maior que zero para calcular a divergência.');

  const liquido = centesimos(p.pesoBrutoKg) - centesimos(p.taraKg);
  const diferenca = Math.abs(liquido - nf);
  const divergencia = Math.floor((2 * diferenca * 10_000 + nf) / (2 * nf));

  return {
    pesoLiquidoKg: liquido / 100,
    divergenciaPercentual: divergencia / 100,
    excedeTolerancia: p.toleranciaPercent !== null && divergencia > centesimos(p.toleranciaPercent),
  };
}

/** O que cabe em `divergencia_percentual` (decimal 10,2): acima disso o banco responde com erro 500. */
const DIVERGENCIA_MAXIMA_PERCENT = 99_999_999.99;

export function violacaoDeDivergencia(p: {
  pesoLiquidoKg: number;
  pesoNfKg: number;
  divergenciaPercentual: number;
}): Violacao | null {
  if (p.divergenciaPercentual <= DIVERGENCIA_MAXIMA_PERCENT) return null;
  return regra(
    'DIVERGENCIA_FORA_DO_LIMITE',
    `O peso da NF (${formatar(p.pesoNfKg, 2)} kg) está muito distante do peso pesado (${formatar(p.pesoLiquidoKg, 2)} kg): confira o peso da NF e o peso bruto.`,
  );
}

export function avaliarRetornoCheia(e: EntradaRetornoCheia): AvaliacaoRetornoCheia {
  const { cacamba, material, pesagem, local, agora, dataHora, dataUltimaMovimentacao } = e;
  const recusar = (violacao: Violacao): AvaliacaoRetornoCheia => ({ violacao });

  if (!cacamba.subcontratadaAtual) {
    return recusar(
      estado(
        'CACAMBA_NAO_ESTA_NA_SUBCONTRATADA',
        `A caçamba ${cacamba.numero} não está em uma subcontratada (situação atual: ${ROTULO_STATUS[cacamba.statusCarga]}), então não há retorno a registrar.`,
      ),
    );
  }
  if (cacamba.statusCarga !== 'EM_ENCHIMENTO') {
    return recusar(
      estado(
        'CACAMBA_NAO_ESTA_EM_ENCHIMENTO',
        `A caçamba ${cacamba.numero} está na subcontratada ${cacamba.subcontratadaAtual.nome}, mas consta como ${ROTULO_STATUS[cacamba.statusCarga]}: só caçamba em enchimento volta cheia.`,
      ),
    );
  }
  if (!material) {
    return recusar(
      regra(
        'MATERIAL_OBRIGATORIO',
        `A caçamba ${cacamba.numero} não tem material registrado: informe o material que veio nela.`,
      ),
    );
  }
  const materialMudou = material.id !== cacamba.materialAtual?.id;
  if (materialMudou) {
    if (!material.ativo) {
      return recusar(regra('MATERIAL_INATIVO', `O material ${material.nome} está inativo.`));
    }
    if (!material.compradora.ativo) {
      return recusar(
        regra(
          'COMPRADORA_INATIVA',
          `A compradora ${material.compradora.nome}, do material ${material.nome}, está inativa.`,
        ),
      );
    }
    if (material.compradora.transportadoraId !== cacamba.proprietarioId) {
      return recusar(
        regra(
          'MATERIAL_DE_OUTRO_PROPRIETARIO',
          `O material ${material.nome} não pode ser usado na caçamba ${cacamba.numero}: a compradora ${material.compradora.nome} não atende o proprietário dela.`,
        ),
      );
    }
    if (!material.permitePoli && ehPoli(cacamba.tipoRecipiente)) {
      return recusar(
        regra(
          'MATERIAL_SO_ROLL_ON',
          `O material ${material.nome} só pode ir em caçamba roll-on, e a ${cacamba.numero} é poli.`,
        ),
      );
    }
  }

  if (!(pesagem.pesoNfKg > 0)) {
    return recusar(regra('PESO_NF_INVALIDO', 'O peso líquido da NF precisa ser maior que zero.'));
  }
  const { pesoLiquidoKg, divergenciaPercentual, excedeTolerancia } = calcularPesagem({
    ...pesagem,
    toleranciaPercent: e.toleranciaPercent,
  });
  if (pesoLiquidoKg <= 0) {
    return recusar(
      regra(
        'PESO_LIQUIDO_INVALIDO',
        `O peso bruto (${formatar(pesagem.pesoBrutoKg, 2)} kg) precisa ser maior que a tara (${formatar(pesagem.taraKg, 2)} kg).`,
      ),
    );
  }
  const foraDoLimite = violacaoDeDivergencia({ pesoLiquidoKg, pesoNfKg: pesagem.pesoNfKg, divergenciaPercentual });
  if (foraDoLimite) return recusar(foraDoLimite);

  if (dataHora.getTime() > agora.getTime() + TOLERANCIA_RELOGIO_MS) {
    return recusar(regra('DATA_NO_FUTURO', 'A data e a hora do retorno não podem estar no futuro.'));
  }
  if (dataUltimaMovimentacao && dataHora.getTime() < dataUltimaMovimentacao.getTime()) {
    return recusar(
      regra(
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
        `O retorno não pode ser anterior à última movimentação da caçamba ${cacamba.numero} (${formatarDataHora(dataUltimaMovimentacao)}).`,
      ),
    );
  }

  const divergenciaTexto = `${formatar(divergenciaPercentual, 2)}%`;
  const toleranciaTexto = `${formatar(e.toleranciaPercent ?? 0, 2)}%`;
  if (excedeTolerancia && !e.justificativa?.trim()) {
    return recusar(
      regra(
        'JUSTIFICATIVA_OBRIGATORIA',
        `A divergência de ${divergenciaTexto} passou da tolerância de ${toleranciaTexto}: informe a justificativa.`,
      ),
    );
  }

  let destino: LocalDoRetorno;
  if (local.informado) {
    destino = local.informado;
    if (!destino.ativo) {
      return recusar(regra('LOCAL_INATIVO', `O local ${destino.nome} está inativo.`));
    }
    if (destino.funcao !== 'CHEIAS_VENDA' && destino.funcao !== 'MISTO') {
      return recusar(
        regra(
          'LOCAL_NAO_RECEBE_CHEIA',
          `O local ${destino.nome} é ${ROTULO_FUNCAO[destino.funcao]} e não recebe caçamba cheia: use um local de cheias ou misto.`,
        ),
      );
    }
  } else {
    const mistos = local.mistosAtivos.filter((l) => l.ativo && l.funcao === 'MISTO');
    if (excedeTolerancia && mistos.length === 1) {
      destino = mistos[0];
    } else {
      return recusar(
        regra(
          'LOCAL_DESTINO_OBRIGATORIO',
          excedeTolerancia
            ? `A divergência passou da tolerância e não há um único local misto ativo para receber a caçamba ${cacamba.numero}: informe o local de destino.`
            : `Informe o local de destino da caçamba ${cacamba.numero}.`,
        ),
      );
    }
  }

  const avisos: AvisoRetorno[] = [];
  if (cacamba.materialAtual && materialMudou) {
    avisos.push({
      codigo: 'MATERIAL_DIFERENTE_DA_SAIDA',
      mensagem: `A caçamba saiu com ${cacamba.materialAtual.nome} e voltou com ${material.nome}.`,
    });
  }
  if (excedeTolerancia) {
    avisos.push({
      codigo: 'CACAMBA_BLOQUEADA',
      mensagem: `A divergência de ${divergenciaTexto} passou da tolerância de ${toleranciaTexto}: a caçamba ${cacamba.numero} ficou bloqueada até a correção da NF.`,
    });
  }

  return {
    resultado: {
      pesoLiquidoKg,
      divergenciaPercentual,
      bloqueada: excedeTolerancia,
      materialId: material.id,
      localDestinoId: destino.id,
      avisos,
    },
  };
}
