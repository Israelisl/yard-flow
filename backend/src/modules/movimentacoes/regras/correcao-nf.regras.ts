import {
  centesimos,
  calcularPesagem,
  formatar,
  violacaoDeDivergencia,
  type AvisoRetorno,
} from './retorno-cheia.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';
import { estado, formatarDataHora, regra, ROTULO_STATUS, type StatusCarga, type Violacao } from './tipos';

export interface EntradaCorrecaoNf {
  cacamba: { numero: string; statusCarga: StatusCarga; bloqueada: boolean };
  /**
   * O retorno que trouxe a caçamba do pátio da subcontratada. A pesagem dele não muda com a correção;
   * a NF vigente é a dele ou, havendo, a da última correção. Nulo quando não há retorno registrado.
   */
  origem: {
    pesoBrutoKg: number;
    taraKg: number;
    numeroNf: string;
    pesoNfKg: number;
  } | null;
  /** O que o operador informou; o que não vier continua como está. */
  correcao: { numeroNf: string | null; pesoNfKg: number | null };
  justificativa: string | null;
  /** Nula quando a empresa desligou a comparação de peso: qualquer correção libera a caçamba. */
  toleranciaPercent: number | null;
  agora: Date;
  dataHora: Date;
  dataUltimaMovimentacao: Date | null;
}

export interface ResultadoCorrecaoNf {
  /** A NF depois da correção: o que mudou e o que continua igual. */
  numeroNf: string;
  pesoNfKg: number;
  pesoLiquidoKg: number;
  divergenciaPercentual: number;
  /** Continua bloqueada enquanto a divergência estiver acima da tolerância. */
  bloqueada: boolean;
  /** A correção é aceita, mas a tela precisa mostrar o desfecho: caçamba liberada ou ainda bloqueada. */
  avisos: AvisoRetorno[];
}

export type AvaliacaoCorrecaoNf =
  { violacao: Violacao; resultado?: undefined } | { violacao?: undefined; resultado: ResultadoCorrecaoNf };

/**
 * Confere a correção da NF da subcontratada em uma caçamba bloqueada por divergência de peso e
 * recalcula a divergência com o peso líquido que já foi pesado. Dentro da tolerância, a caçamba é
 * liberada; acima dela, continua bloqueada e a correção exige justificativa.
 * Devolve a primeira regra violada (na ordem abaixo) ou o resultado. Não acessa o banco.
 */
export function avaliarCorrecaoNf(e: EntradaCorrecaoNf): AvaliacaoCorrecaoNf {
  const { cacamba, origem, correcao, agora, dataHora, dataUltimaMovimentacao } = e;
  const recusar = (violacao: Violacao): AvaliacaoCorrecaoNf => ({ violacao });

  // 1. há uma NF de subcontratada a corrigir?
  if (!cacamba.bloqueada) {
    return recusar(
      estado(
        'CACAMBA_NAO_ESTA_BLOQUEADA',
        `A caçamba ${cacamba.numero} não está bloqueada (situação atual: ${ROTULO_STATUS[cacamba.statusCarga]}): só a caçamba bloqueada por divergência de peso tem NF a corrigir.`,
      ),
    );
  }
  if (!origem) {
    return recusar(
      estado(
        'CACAMBA_BLOQUEADA_SEM_RETORNO',
        `A caçamba ${cacamba.numero} está bloqueada, mas não há retorno registrado com a NF da subcontratada: não há o que corrigir.`,
      ),
    );
  }

  // 2. a correção muda alguma coisa?
  const numeroNf = correcao.numeroNf ?? origem.numeroNf;
  const pesoNfKg = correcao.pesoNfKg ?? origem.pesoNfKg;
  if (numeroNf === origem.numeroNf && centesimos(pesoNfKg) === centesimos(origem.pesoNfKg)) {
    return recusar(
      regra(
        'CORRECAO_SEM_ALTERACAO',
        `Nada a corrigir: informe um número ou um peso de NF diferente do atual (${origem.numeroNf}, ${formatar(origem.pesoNfKg, 2)} kg).`,
      ),
    );
  }
  if (!(centesimos(pesoNfKg) > 0)) {
    return recusar(regra('PESO_NF_INVALIDO', 'O peso líquido da NF precisa ser maior que zero.'));
  }

  // 3. nova divergência, com o peso líquido que já foi pesado
  const { pesoLiquidoKg, divergenciaPercentual, excedeTolerancia } = calcularPesagem({
    pesoBrutoKg: origem.pesoBrutoKg,
    taraKg: origem.taraKg,
    pesoNfKg,
    toleranciaPercent: e.toleranciaPercent,
  });

  const foraDoLimite = violacaoDeDivergencia({ pesoLiquidoKg, pesoNfKg, divergenciaPercentual });
  if (foraDoLimite) return recusar(foraDoLimite);

  // 4. a data faz sentido?
  if (dataHora.getTime() > agora.getTime() + TOLERANCIA_RELOGIO_MS) {
    return recusar(regra('DATA_NO_FUTURO', 'A data e a hora da correção não podem estar no futuro.'));
  }
  if (dataUltimaMovimentacao && dataHora.getTime() < dataUltimaMovimentacao.getTime()) {
    return recusar(
      regra(
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
        `A correção não pode ser anterior à última movimentação da caçamba ${cacamba.numero} (${formatarDataHora(dataUltimaMovimentacao)}).`,
      ),
    );
  }

  // 5. se a divergência continua acima da tolerância, a correção precisa de justificativa
  const divergenciaTexto = `${formatar(divergenciaPercentual, 2)}%`;
  const toleranciaTexto = `${formatar(e.toleranciaPercent ?? 0, 2)}%`;
  if (excedeTolerancia && !e.justificativa?.trim()) {
    return recusar(
      regra(
        'JUSTIFICATIVA_OBRIGATORIA',
        `A divergência continua em ${divergenciaTexto}, acima da tolerância de ${toleranciaTexto}: informe a justificativa.`,
      ),
    );
  }

  // 6. aceita: a caçamba é liberada ou continua bloqueada
  const aviso: AvisoRetorno = excedeTolerancia
    ? {
        codigo: 'CACAMBA_CONTINUA_BLOQUEADA',
        mensagem: `A divergência é de ${divergenciaTexto}, ainda acima da tolerância de ${toleranciaTexto}: a caçamba ${cacamba.numero} continua bloqueada.`,
      }
    : {
        codigo: 'CACAMBA_LIBERADA',
        mensagem:
          e.toleranciaPercent === null
            ? `A comparação de peso está desligada: a caçamba ${cacamba.numero} foi liberada, com divergência de ${divergenciaTexto}.`
            : `A divergência caiu para ${divergenciaTexto}, dentro da tolerância de ${toleranciaTexto}: a caçamba ${cacamba.numero} foi liberada.`,
      };

  return {
    resultado: {
      numeroNf,
      pesoNfKg,
      pesoLiquidoKg,
      divergenciaPercentual,
      bloqueada: excedeTolerancia,
      avisos: [aviso],
    },
  };
}
