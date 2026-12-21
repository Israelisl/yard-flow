'use client';

import { useEffect, useRef, useState } from 'react';

const LINHAS_RESPOSTA_DEMO = [
  '2 caçambas bloqueadas no momento:',
  'R014 · Unidade Alfa · Divergência +6,2% · NF 48210',
  'P008 · Obra Centro · Divergência -5,1% · NF 48219',
  'Ação: aguarda conferência e correção de NF pelo Controle.',
] as const;

export function SecaoChatConsulta() {
  const [animado, setAnimado] = useState(false);
  const secaoRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const el = secaoRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setAnimado(true);
          observer.disconnect();
        }
      },
      { threshold: 0.3 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="chat-consulta"
      ref={secaoRef}
      aria-labelledby="titulo-chat-consulta"
      className="home-secao-divisoria chat-demo-secao"
    >
      <div className="chat-demo-grid">
        <div className="chat-demo-texto">
          <span className="hero-eyebrow mono" style={{ marginBottom: '6px' }}>
            Consulta operacional em leitura
          </span>
          <h2 id="titulo-chat-consulta" style={{ margin: '0 0 12px' }}>
            Pergunte ao sistema e receba a resposta pronta
          </h2>
          <p className="fluxo-detalhe" style={{ marginBottom: '16px' }}>
            Em vez de montar filtros ou exportar tabelas para responder uma dúvida rápida, a equipe escolhe perguntas
            prontas ou digita em linguagem comum. O sistema responde de forma direta, respeitando o perfil de quem
            consulta e sem expor dados brutos fora do escopo.
          </p>

          <div
            className={animado ? 'chat-demo-dialogo chat-demo-dialogo-ativo' : 'chat-demo-dialogo'}
            aria-label="Exemplo de pergunta e resposta da consulta operacional"
          >
            <div className="chat-demo-pergunta">
              <span className="mono chat-demo-rotulo">PERGUNTA</span>
              <p>Quais caçambas estão bloqueadas por divergência de NF?</p>
            </div>
            <div className="chat-demo-resposta">
              <span className="mono chat-demo-rotulo">RESPOSTA DO SISTEMA</span>
              <ul className="chat-demo-linhas mono">
                {LINHAS_RESPOSTA_DEMO.map((linha, idx) => (
                  <li key={linha} style={{ '--linha-idx': idx } as React.CSSProperties}>
                    {linha}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <figure className="chat-demo-midia">
          <div className="midia-moldura-print">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/print-chat-consulta.webp"
              alt="Captura da tela de consulta operacional mostrando perguntas prontas e resposta sobre caçambas bloqueadas por divergência de NF"
              width={1344}
              height={756}
              loading="lazy"
            />
          </div>
          <figcaption className="mono midia-legenda">
            Exemplo com dados de demonstração · Consulta somente leitura
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
