'use client';

import { useState } from 'react';

interface RegraImpedimento {
  id: string;
  situacao: string;
  acao: string;
  seloFechado: string;
  seloAberto: string;
}

const REGRAS_IMPEDIMENTO: readonly RegraImpedimento[] = [
  {
    id: 'divergencia-nf',
    situacao: 'Venda de caçamba com divergência entre peso aferido e nota fiscal',
    acao: 'Quando a diferença passa da tolerância configurada pela empresa, o sistema bloqueia a caçamba automaticamente até o Controle registrar a correção de NF.',
    seloFechado: 'BLOQUEIO',
    seloAberto: 'CONFERÊNCIA',
  },
  {
    id: 'compatibilidade',
    situacao: 'Saída com recipiente ou material incompatível',
    acao: 'Antes de confirmar a expedição, o sistema confere tipo de caçamba, perfil de uso e material vinculado, impedindo erros de alocação no pátio.',
    seloFechado: 'IMPEDIDO',
    seloAberto: 'VALIDADO',
  },
  {
    id: 'edicao-silenciosa',
    situacao: 'Alteração silenciosa de movimentação já concluída',
    acao: 'O histórico operacional não é sobrescrito. Qualquer ajuste acontece por estorno formal ou correção de NF, sempre com justificativa e autor registrados.',
    seloFechado: 'IMUTÁVEL',
    seloAberto: 'AUDITADO',
  },
  {
    id: 'coleta-bloqueada',
    situacao: 'Programação de coleta para caçamba vazia ou bloqueada',
    acao: 'A fila diária de coletas aceita apenas caçambas cheias e liberadas, evitando caminhão acionado sem carga pronta para saída.',
    seloFechado: 'TRAVADO',
    seloAberto: 'LIBERADO',
  },
  {
    id: 'perfil-indevido',
    situacao: 'Ação operacional fora do papel do usuário',
    acao: 'Cada perfil executa apenas o que compete à sua função: a logística não estorna nem libera bloqueio de NF, e o auditor atua apenas em leitura.',
    seloFechado: 'RESTRITO',
    seloAberto: 'POR PERFIL',
  },
  {
    id: 'ciclo-incompleto',
    situacao: 'Retorno ou venda fora da sequência do ciclo da caçamba',
    acao: 'O sistema impede registrar retorno sem saída ativa ou venda sem carga aferida, mantendo a posição real do pátio sempre coerente.',
    seloFechado: 'RECUSADO',
    seloAberto: 'SEQUÊNCIA',
  },
];

export function SecaoOQueImpede() {
  const [abertaId, setAbertaId] = useState<string | null>(REGRAS_IMPEDIMENTO[0].id);

  return (
    <section id="o-que-impede" aria-labelledby="titulo-impede" className="home-secao-divisoria">
      <div style={{ marginBottom: '24px' }}>
        <span className="hero-eyebrow mono" style={{ marginBottom: '4px' }}>
          Regras ativas no fluxo
        </span>
        <h2 id="titulo-impede" style={{ margin: 0 }}>
          O que o sistema impede
        </h2>
      </div>

      <div className="impede-lista">
        {REGRAS_IMPEDIMENTO.map((regra) => {
          const aberta = abertaId === regra.id;
          return (
            <div key={regra.id} className={aberta ? 'impede-item impede-item-aberto' : 'impede-item'}>
              <button
                type="button"
                className="impede-trigger"
                aria-expanded={aberta}
                aria-controls={`impede-painel-${regra.id}`}
                onClick={() => setAbertaId(aberta ? null : regra.id)}
              >
                <span className="impede-situacao">{regra.situacao}</span>
                <span className={aberta ? 'impede-selo impede-selo-aberto mono' : 'impede-selo mono'}>
                  {aberta ? regra.seloAberto : regra.seloFechado}
                </span>
              </button>
              <div
                id={`impede-painel-${regra.id}`}
                className={aberta ? 'impede-painel impede-painel-aberto' : 'impede-painel'}
              >
                <div className="impede-painel-inner">
                  <p className="impede-acao">{regra.acao}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
