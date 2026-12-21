'use client';

import { useEffect, useRef, useState } from 'react';

export interface EtapaFluxo {
  codigo: string;
  titulo: string;
  resumo: string;
  detalhe: string;
  registros: readonly string[];
  imagem: string;
  alt: string;
  largura: number;
  altura: number;
}

const CLASSE_ANIMACAO_FOTO: Record<string, string> = {
  '01': 'fluxo-foto-anim-01',
  '02': 'fluxo-foto-anim-02',
  '03': 'fluxo-foto-anim-03',
  '04': 'fluxo-foto-anim-04',
};

export function FluxoEditorial({ etapas }: { etapas: readonly EtapaFluxo[] }) {
  const [ativa, setAtiva] = useState(0);
  const [reveladas, setReveladas] = useState<Record<string, boolean>>({});
  const refs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = Number((entry.target as HTMLElement).dataset.etapaIdx);
          const codigo = (entry.target as HTMLElement).dataset.etapaCodigo;
          if (!Number.isNaN(idx)) setAtiva(idx);
          if (codigo && !reduzido) {
            setReveladas((prev) => (prev[codigo] ? prev : { ...prev, [codigo]: true }));
          }
        }
      },
      { threshold: 0.35 },
    );

    for (const el of refs.current) {
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [etapas]);

  function irParaEtapa(idx: number) {
    if (idx < 0) return;
    if (idx >= etapas.length) {
      const destino = document.getElementById('chat-consulta');
      destino?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setAtiva(idx);
    const el = refs.current[idx];
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus({ preventScroll: true });
  }

  function aoTeclar(e: React.KeyboardEvent<HTMLElement>, idx: number) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      irParaEtapa(idx + 1);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      irParaEtapa(idx - 1);
    }
  }

  return (
    <div className="fluxo-etapas-lista">
      <nav className="fluxo-indicador mono" aria-label="Navegação entre etapas do fluxo">
        {etapas.map((etapa, idx) => (
          <button
            key={etapa.codigo}
            type="button"
            className={idx === ativa ? 'fluxo-pill fluxo-pill-ativa' : 'fluxo-pill'}
            aria-current={idx === ativa ? 'step' : undefined}
            onClick={() => irParaEtapa(idx)}
          >
            {etapa.codigo} · {etapa.titulo}
          </button>
        ))}
      </nav>

      {etapas.map((etapa, idx) => {
        const invertida = idx % 2 === 1;
        const visivel = Boolean(reveladas[etapa.codigo]);
        const classeAnim = CLASSE_ANIMACAO_FOTO[etapa.codigo] ?? 'fluxo-foto-anim-01';
        const ultima = idx === etapas.length - 1;

        return (
          <article
            key={etapa.codigo}
            id={`fluxo-etapa-${etapa.codigo}`}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            tabIndex={0}
            data-etapa-idx={idx}
            data-etapa-codigo={etapa.codigo}
            aria-labelledby={`titulo-etapa-${etapa.codigo}`}
            onKeyDown={(e) => aoTeclar(e, idx)}
            className={[
              'fluxo-secao',
              invertida ? 'fluxo-secao-invertida' : '',
              idx === ativa ? 'fluxo-secao-ativa' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <div className="fluxo-texto">
              <span className="fluxo-marcador mono">
                ETAPA {etapa.codigo} / 0{etapas.length}
              </span>
              <h3 id={`titulo-etapa-${etapa.codigo}`} className="fluxo-titulo">
                {etapa.titulo}
              </h3>
              <p className="fluxo-resumo">{etapa.resumo}</p>
              <p className="fluxo-detalhe">{etapa.detalhe}</p>

              <ul className="fluxo-registros">
                {etapa.registros.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              <div className="fluxo-acoes">
                <button type="button" className="btn-secondary fluxo-btn-proxima" onClick={() => irParaEtapa(idx + 1)}>
                  {ultima ? 'Ver consulta operacional' : 'Próxima etapa'}
                </button>
              </div>
            </div>

            <figure className="fluxo-midia">
              <div className="fluxo-midia-moldura">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={etapa.imagem}
                  alt={etapa.alt}
                  width={etapa.largura}
                  height={etapa.altura}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  className={visivel ? `fluxo-foto ${classeAnim} fluxo-foto-visivel` : `fluxo-foto ${classeAnim}`}
                />
              </div>
            </figure>
          </article>
        );
      })}
    </div>
  );
}
