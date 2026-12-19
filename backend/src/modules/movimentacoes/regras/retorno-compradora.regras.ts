import type { AvisoRetorno, LocalDoRetorno, MaterialDoRetorno } from './retorno-cheia.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';
import {
  ehPoli,
  estado,
  formatarDataHora,
  regra,
  ROTULO_FUNCAO,
  ROTULO_STATUS,
  type PerfilUso,
  type StatusCarga,
  type TipoRecipiente,
  type Violacao,
} from './tipos';

const ROTULO_TIPO: Record<TipoRecipiente, string> = {
  ROLL_ON_ECOLOGICA: 'roll-on ecológica',
  ROLL_ON_RETA: 'roll-on reta',
  POLI_ECOLOGICA: 'poli ecológica',
  POLI_CONVENCIONAL: 'poli convencional',
};

export interface CacambaQueChega {
  numero: string;
  tipoRecipiente: TipoRecipiente;
  perfilUso: PerfilUso;
  statusCarga: StatusCarga;
  proprietarioId: number;
}

export interface FixaNaBaia {
  id: number;
  numero: string;
  tipoRecipiente: TipoRecipiente;
  perfilUso: PerfilUso;
  statusCarga: StatusCarga;
  subcontratadaAtual: { nome: string } | null;
  local: LocalDoRetorno | null;
  material: MaterialDoRetorno | null;
}

export function avaliarCacambaQueChega(chega: CacambaQueChega): Violacao | null {
  if (chega.statusCarga !== 'COLETADA') {
    return estado(
      'CACAMBA_NAO_ESTA_COLETADA',
      `A caçamba ${chega.numero} consta como ${ROTULO_STATUS[chega.statusCarga]}: só caçamba coletada volta da compradora.`,
    );
  }
  return null;
}

export function avaliarSubstituicao(chega: CacambaQueChega, fixa: FixaNaBaia): Violacao | null {
  if (fixa.subcontratadaAtual) {
    return estado(
      'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
      `A caçamba ${fixa.numero} está na subcontratada ${fixa.subcontratadaAtual.nome}, e não numa baia do pátio.`,
    );
  }
  if (fixa.statusCarga !== 'EM_ENCHIMENTO') {
    return estado(
      'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
      `A caçamba ${fixa.numero} consta como ${ROTULO_STATUS[fixa.statusCarga]}: só uma fixa em enchimento na baia pode ser substituída.`,
    );
  }
  if (!fixa.local || (fixa.local.funcao !== 'FIXAS' && fixa.local.funcao !== 'MISTO')) {
    return estado(
      'CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA',
      `A caçamba ${fixa.numero} não está num local de fixas nem misto, então não ocupa uma baia.`,
    );
  }
  if (!fixa.material) {
    return estado(
      'CACAMBA_SUBSTITUIDA_SEM_MATERIAL',
      `A caçamba ${fixa.numero} não tem material registrado: não há material para a caçamba ${chega.numero} assumir.`,
    );
  }
  if (chega.perfilUso !== fixa.perfilUso) {
    return regra(
      'PERFIL_DIFERENTE_DA_SUBSTITUIDA',
      chega.perfilUso === 'SOMENTE_FIXA'
        ? `A caçamba ${chega.numero} é somente-fixa e só entra no lugar de outra somente-fixa; a ${fixa.numero} é de giro.`
        : `A caçamba ${fixa.numero} é somente-fixa e só é substituída por outra somente-fixa; a ${chega.numero} é de giro.`,
    );
  }
  if (chega.tipoRecipiente !== fixa.tipoRecipiente) {
    return regra(
      'TIPO_DIFERENTE_DA_SUBSTITUIDA',
      `A caçamba ${chega.numero} é ${ROTULO_TIPO[chega.tipoRecipiente]} e a ${fixa.numero} é ${ROTULO_TIPO[fixa.tipoRecipiente]}: a troca é só entre caçambas do mesmo tipo.`,
    );
  }

  const { material } = fixa;
  if (!material.ativo) {
    return regra('MATERIAL_INATIVO', `O material ${material.nome}, da caçamba ${fixa.numero}, está inativo.`);
  }
  if (!material.compradora.ativo) {
    return regra(
      'COMPRADORA_INATIVA',
      `A compradora ${material.compradora.nome}, do material ${material.nome}, está inativa.`,
    );
  }
  if (material.compradora.transportadoraId !== chega.proprietarioId) {
    return regra(
      'MATERIAL_DE_OUTRO_PROPRIETARIO',
      `O material ${material.nome} não pode ser usado na caçamba ${chega.numero}: a compradora ${material.compradora.nome} não atende o proprietário dela.`,
    );
  }
  if (!material.permitePoli && ehPoli(chega.tipoRecipiente)) {
    return regra(
      'MATERIAL_SO_ROLL_ON',
      `O material ${material.nome} só pode ir em caçamba roll-on, e a ${chega.numero} é poli.`,
    );
  }
  if (!fixa.local.ativo) {
    return regra('LOCAL_INATIVO', `O local ${fixa.local.nome}, da caçamba ${fixa.numero}, está inativo.`);
  }
  return null;
}

export interface EntradaRetornoCompradora {
  cacamba: CacambaQueChega;
  substituida: {
    fixa: FixaNaBaia;
    escolhidaPeloSistema: boolean;
    dataUltimaMovimentacao: Date | null;
  } | null;
  local: {
    informado: LocalDoRetorno | null;
    vaziasAtivos: LocalDoRetorno[];
  };
  agora: Date;
  dataHora: Date;
  dataUltimaMovimentacao: Date | null;
}

export type ResultadoRetornoCompradora =
  | { troca: false; localDestinoId: number; avisos: AvisoRetorno[] }
  | { troca: true; localDestinoId: number; materialId: number; substituidaId: number; avisos: AvisoRetorno[] };

export type AvaliacaoRetornoCompradora =
  { violacao: Violacao; resultado?: undefined } | { violacao?: undefined; resultado: ResultadoRetornoCompradora };

export function avaliarRetornoCompradora(e: EntradaRetornoCompradora): AvaliacaoRetornoCompradora {
  const { cacamba, substituida, local, agora, dataHora, dataUltimaMovimentacao } = e;
  const recusar = (violacao: Violacao): AvaliacaoRetornoCompradora => ({ violacao });

  const naoColetada = avaliarCacambaQueChega(cacamba);
  if (naoColetada) return recusar(naoColetada);
  if (!substituida && cacamba.perfilUso === 'SOMENTE_FIXA') {
    return recusar(
      regra(
        'CACAMBA_SUBSTITUIDA_OBRIGATORIA',
        `A caçamba ${cacamba.numero} é somente-fixa e só volta entrando na baia, e não há uma única fixa que ela possa substituir: informe qual.`,
      ),
    );
  }
  if (substituida) {
    const violacao = avaliarSubstituicao(cacamba, substituida.fixa);
    if (violacao) return recusar(violacao);
  }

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

  if (substituida) {
    const { fixa, escolhidaPeloSistema } = substituida;
    const ultimaDaFixa = substituida.dataUltimaMovimentacao;
    if (ultimaDaFixa && dataHora.getTime() < ultimaDaFixa.getTime()) {
      return recusar(
        regra(
          'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
          `A troca não pode ser anterior à última movimentação da caçamba ${fixa.numero} (${formatarDataHora(ultimaDaFixa)}).`,
        ),
      );
    }
    const baia = fixa.local!;
    const material = fixa.material!;
    const avisos: AvisoRetorno[] = [];
    if (escolhidaPeloSistema) {
      avisos.push({
        codigo: 'SUBSTITUIDA_ESCOLHIDA_PELO_SISTEMA',
        mensagem: `A caçamba ${fixa.numero} era a única fixa que a ${cacamba.numero} podia substituir.`,
      });
    }
    avisos.push({
      codigo: 'FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA',
      mensagem: `A caçamba ${cacamba.numero} entrou no lugar da ${fixa.numero} em ${baia.nome}, com ${material.nome}; a ${fixa.numero} ficou cheia para venda.`,
    });
    return {
      resultado: {
        troca: true,
        localDestinoId: baia.id,
        materialId: material.id,
        substituidaId: fixa.id,
        avisos,
      },
    };
  }

  let destino: LocalDoRetorno;
  if (local.informado) {
    destino = local.informado;
    if (!destino.ativo) {
      return recusar(regra('LOCAL_INATIVO', `O local ${destino.nome} está inativo.`));
    }
    if (destino.funcao !== 'VAZIAS_GIRO') {
      return recusar(
        regra(
          'LOCAL_NAO_RECEBE_VAZIA',
          destino.funcao === 'FIXAS' || destino.funcao === 'MISTO'
            ? `Para a caçamba ${cacamba.numero} entrar na baia de ${destino.nome}, informe a fixa que ela substitui (troca de fixas).`
            : `O local ${destino.nome} é ${ROTULO_FUNCAO[destino.funcao]} e não recebe caçamba vazia: use um local de vazias.`,
        ),
      );
    }
  } else {
    const candidatos = local.vaziasAtivos.filter((l) => l.ativo && l.funcao === 'VAZIAS_GIRO');
    if (candidatos.length !== 1) {
      return recusar(
        regra(
          'LOCAL_DESTINO_OBRIGATORIO',
          `Informe o local de destino da caçamba ${cacamba.numero}: não há um único local de vazias ativo para recebê-la.`,
        ),
      );
    }
    destino = candidatos[0];
  }

  return { resultado: { troca: false, localDestinoId: destino.id, avisos: [] } };
}
