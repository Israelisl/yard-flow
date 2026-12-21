'use client';

import { useEffect, useRef, useState } from 'react';

export interface IndicadoresResumo {
  total: number;
  vazias: number;
  cheias: number;
  bloqueadas: number;
}

export function ResumoOperacaoAnimado({ indicadores }: { indicadores: IndicadoresResumo }) {
  const [valores, setValores] = useState<IndicadoresResumo>(indicadores);
  const iniciadoRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const el = wrapRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) || iniciadoRef.current) return;
        iniciadoRef.current = true;
        observer.disconnect();

        const duracao = 520;
        const inicio = performance.now();

        function passo(agora: number) {
          const progresso = Math.min(1, (agora - inicio) / duracao);
          const curva = 1 - Math.pow(1 - progresso, 3);
          setValores({
            total: Math.round(indicadores.total * curva),
            vazias: Math.round(indicadores.vazias * curva),
            cheias: Math.round(indicadores.cheias * curva),
            bloqueadas: Math.round(indicadores.bloqueadas * curva),
          });
          if (progresso < 1) {
            requestAnimationFrame(passo);
          }
        }

        requestAnimationFrame(passo);
      },
      { threshold: 0.35 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [indicadores]);

  return (
    <div ref={wrapRef} className="summary-strip summary-strip-band">
      <div className="summary-cell">
        <p className="summary-label mono">Total de caçambas</p>
        <p className="summary-value mono">{valores.total}</p>
      </div>
      <div className="summary-cell">
        <p className="summary-label mono">Vazias no pátio</p>
        <p className="summary-value mono" style={{ color: 'var(--ok)' }}>
          {valores.vazias}
        </p>
      </div>
      <div className="summary-cell">
        <p className="summary-label mono">Cheias p/ venda</p>
        <p className="summary-value mono" style={{ color: 'var(--warn)' }}>
          {valores.cheias}
        </p>
      </div>
      <div className="summary-cell">
        <p className="summary-label mono">Bloqueadas por NF</p>
        <p className="summary-value mono" style={{ color: 'var(--danger)' }}>
          {valores.bloqueadas}
        </p>
      </div>
    </div>
  );
}
