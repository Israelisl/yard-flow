import {
  centesimos,
  formatar,
  type AvisoRetorno,
  type LocalDoRetorno,
  type MaterialDoRetorno,
} from './retorno-cheia.regras';
import { TOLERANCIA_RELOGIO_MS } from './saida-vazia.regras';
import {
  ehPoli,
  estado,
  formatarDataHora,
  regra,
  ROTULO_FUNCAO,
  type PerfilUso,
  type StatusCarga,
  type TipoRecipiente,
  type Violacao,
} from './tipos';

export interface EntradaVendaColeta {
  cacamba: {
    numero: string;
    tipoRecipiente: TipoRecipiente;
    perfilUso: PerfilUso;
    statusCarga: StatusCarga;
    bloqueada: boolean;
    proprietarioId: number;
    subcontratadaAtual: { nome: string } | null;
    materialAtual: { id: number; nome: string } | null;
  };
  material: MaterialDoRetorno;
  materialNaColeta: { id: number; nome: string } | null;
  pesagem: { pesoBrutoKg: number; taraKg: number };
  numeroNf: string | null;
  local: {
    informado: LocalDoRetorno | null;
    foraDeOperacaoAtivos: LocalDoRetorno[];
  };
  agora: Date;
  dataHora: Date;
  dataUltimaMovimentacao: Date | null;
}

export interface ResultadoVendaColeta {
  pesoLiquidoKg: number;
  materialId: number;
  localDestinoId: number;
  avisos: AvisoRetorno[];
}

export type AvaliacaoVendaColeta =
  { violacao: Violacao; resultado?: undefined } | { violacao?: undefined; resultado: ResultadoVendaColeta };

export function avaliarVendaColeta(e: EntradaVendaColeta): AvaliacaoVendaColeta {
  const { cacamba, material, pesagem, local, agora, dataHora, dataUltimaMovimentacao } = e;
  const recusar = (violacao: Violacao): AvaliacaoVendaColeta => ({ violacao });

  if (cacamba.subcontratadaAtual) {
    return recusar(
      estado(
        'CACAMBA_AINDA_NA_SUBCONTRATADA',
        `A caçamba ${cacamba.numero} ainda está na subcontratada ${cacamba.subcontratadaAtual.nome}: registre o retorno dela antes de vender.`,
      ),
    );
  }
  if (cacamba.statusCarga === 'COLETADA') {
    return recusar(
      estado('CACAMBA_JA_COLETADA', `A caçamba ${cacamba.numero} já foi coletada e está fora de operação.`),
    );
  }
  if (cacamba.bloqueada) {
    return recusar(
      estado(
        'CACAMBA_BLOQUEADA_PARA_VENDA',
        `A caçamba ${cacamba.numero} está bloqueada por divergência de peso: corrija a NF da subcontratada antes de vendê-la.`,
      ),
    );
  }
  if (cacamba.statusCarga === 'VAZIA' && cacamba.perfilUso === 'SOMENTE_FIXA') {
    return recusar(
      regra(
        'CACAMBA_SOMENTE_FIXA',
        `A caçamba ${cacamba.numero} é somente-fixa e consta como vazia: só caçamba de giro vazia pode ser vendida, e só com a carga confirmada pela pesagem.`,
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
          `O material ${material.nome} não pode ser vendido na caçamba ${cacamba.numero}: a compradora ${material.compradora.nome} não atende o proprietário dela.`,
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

  const liquido = centesimos(pesagem.pesoBrutoKg) - centesimos(pesagem.taraKg);
  if (liquido <= 0) {
    const pesos = `O peso bruto (${formatar(pesagem.pesoBrutoKg, 2)} kg) precisa ser maior que a tara (${formatar(pesagem.taraKg, 2)} kg)`;
    return recusar(
      regra(
        'PESO_LIQUIDO_INVALIDO',
        cacamba.statusCarga === 'VAZIA'
          ? `${pesos}: a caçamba consta como vazia e só se vende com a carga confirmada pela pesagem.`
          : `${pesos}.`,
      ),
    );
  }

  if (dataHora.getTime() > agora.getTime() + TOLERANCIA_RELOGIO_MS) {
    return recusar(regra('DATA_NO_FUTURO', 'A data e a hora da venda não podem estar no futuro.'));
  }
  if (dataUltimaMovimentacao && dataHora.getTime() < dataUltimaMovimentacao.getTime()) {
    return recusar(
      regra(
        'DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO',
        `A venda não pode ser anterior à última movimentação da caçamba ${cacamba.numero} (${formatarDataHora(dataUltimaMovimentacao)}).`,
      ),
    );
  }

  let destino: LocalDoRetorno;
  if (local.informado) {
    destino = local.informado;
    if (!destino.ativo) {
      return recusar(regra('LOCAL_INATIVO', `O local ${destino.nome} está inativo.`));
    }
    if (destino.funcao !== 'FORA_OPERACAO') {
      return recusar(
        regra(
          'LOCAL_NAO_RECEBE_COLETADA',
          `O local ${destino.nome} é ${ROTULO_FUNCAO[destino.funcao]} e não recebe caçamba coletada: use um local fora de operação.`,
        ),
      );
    }
  } else {
    const candidatos = local.foraDeOperacaoAtivos.filter((l) => l.ativo && l.funcao === 'FORA_OPERACAO');
    if (candidatos.length !== 1) {
      return recusar(
        regra(
          'LOCAL_DESTINO_OBRIGATORIO',
          `Informe o local de destino da caçamba ${cacamba.numero}: não há um único local fora de operação ativo para recebê-la.`,
        ),
      );
    }
    destino = candidatos[0];
  }

  const avisos: AvisoRetorno[] = [];
  if (cacamba.materialAtual && materialMudou) {
    avisos.push({
      codigo: 'MATERIAL_DIFERENTE_DO_DA_CACAMBA',
      mensagem: `A caçamba ${cacamba.numero} estava com ${cacamba.materialAtual.nome} e a venda informa ${material.nome}.`,
    });
  }
  if (e.materialNaColeta) {
    avisos.push({
      codigo: 'MATERIAL_COM_NOME_DE_VENDA',
      mensagem: `O material ${material.nome} é vendido como ${e.materialNaColeta.nome}: a venda ficou registrada com esse nome.`,
    });
  }
  if (e.numeroNf === null) {
    avisos.push({
      codigo: 'NF_PENDENTE',
      mensagem: `A venda da caçamba ${cacamba.numero} foi registrada sem NF: ela fica como NF pendente até o número ser informado.`,
    });
  }

  return {
    resultado: {
      pesoLiquidoKg: liquido / 100,
      materialId: (e.materialNaColeta ?? material).id,
      localDestinoId: destino.id,
      avisos,
    },
  };
}
