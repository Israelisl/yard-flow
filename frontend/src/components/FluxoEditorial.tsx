'use client';

import { useState } from 'react';

export interface EtapaFluxo {
  codigo: string;
  titulo: string;
  resumo: string;
  detalhe: string;
  imagem: string;
  alt: string;
}

const ANIMACAO_FOTO: Record<string, string> = {
  '01': 'stage-anim-01',
  '02': 'stage-anim-02',
  '03': 'stage-anim-03',
  '04': 'stage-anim-04',
};

export function FluxoEditorial({ etapas }: { etapas: readonly EtapaFluxo[] }) {
  const [ativa, setAtiva] = useState(0);
  const etapaAtual = etapas[ativa] ?? etapas[0];
  const classeAnimacao = ANIMACAO_FOTO[etapaAtual.codigo] ?? 'stage-anim-01';

  return (
    <div className="editorial-flow">
      <div className="editorial-list" role="tablist" aria-label="Etapas do fluxo operacional">
        {etapas.map((etapa, idx) => {
          const selecionada = idx === ativa;
          return (
            <div key={etapa.codigo} className={selecionada ? 'editorial-row editorial-row-ativa' : 'editorial-row'}>
              <button
                type="button"
                role="tab"
                aria-selected={selecionada}
                className="editorial-trigger"
                onClick={() => setAtiva(idx)}
              >
                <span className="editorial-num mono">{etapa.codigo}</span>
                <span className="editorial-heading">
                  <span className="editorial-title">{etapa.titulo}</span>
                  <span className="editorial-sub">{etapa.resumo}</span>
                </span>
              </button>

              <div className={selecionada ? 'editorial-collapse editorial-collapse-aberto' : 'editorial-collapse'}>
                <div className="editorial-collapse-inner">
                  <div className="editorial-expand">
                    <p className="editorial-detail">{etapa.detalhe}</p>
                    <div className="editorial-mobile-photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={etapa.imagem} alt={etapa.alt} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <figure className="editorial-stage" aria-live="polite">
        <div className="editorial-stage-frame">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={etapaAtual.codigo} src={etapaAtual.imagem} alt={etapaAtual.alt} className={classeAnimacao} />
        </div>
        <figcaption className="editorial-caption mono">
          <span>
            ETAPA {etapaAtual.codigo} / 0{etapas.length}
          </span>
          <span>{etapaAtual.titulo.toUpperCase()}</span>
        </figcaption>
      </figure>
    </div>
  );
}
