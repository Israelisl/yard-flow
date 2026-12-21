'use client';

import { useEffect, useRef, useState } from 'react';

interface EventoRastreabilidade {
  hora: string;
  titulo: string;
  detalhe: string;
  estado: 'normal' | 'alerta' | 'ok';
}

const EVENTOS_EXEMPLO: readonly EventoRastreabilidade[] = [
  {
    hora: '08:12',
    titulo: 'Saída vazia para Unidade Alfa',
    detalhe: 'Caçamba R014 (roll-on, tara 2.400 kg) alocada para aço carbono com motorista registrado.',
    estado: 'normal',
  },
  {
    hora: '14:05',
    titulo: 'Retorno cheio na balança',
    detalhe: 'Peso bruto 11.920 kg, líquido aferido 9.520 kg comparado com NF 48210 (8.960 kg).',
    estado: 'normal',
  },
  {
    hora: '14:06',
    titulo: 'Bloqueio automático por divergência',
    detalhe: 'Diferença de +6,2% acima da tolerância de 4%. Venda e coleta ficam bloqueadas automaticamente.',
    estado: 'alerta',
  },
  {
    hora: '14:40',
    titulo: 'Correção de NF pelo Controle',
    detalhe: 'Nota complementar vinculada com justificativa registrada e histórico anterior mantido intacto.',
    estado: 'ok',
  },
  {
    hora: '16:15',
    titulo: 'Coleta agendada e venda registrada',
    detalhe: 'Programação concluída automaticamente ao registrar a saída para a compradora.',
    estado: 'ok',
  },
];

export function SecaoRastreabilidade() {
  const [progresso, setProgresso] = useState(1);
  const listaRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let rafId = 0;

    function atualizar() {
      rafId = 0;
      const el = listaRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const alturaViewport = window.innerHeight || 800;
      const percorrido = alturaViewport * 0.72 - rect.top;
      const frac = Math.max(0.08, Math.min(1, percorrido / Math.max(1, rect.height)));
      setProgresso(frac);
    }

    function agendar() {
      if (!rafId) rafId = requestAnimationFrame(atualizar);
    }

    agendar();
    window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', agendar, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('resize', agendar);
    };
  }, []);

  return (
    <section id="rastreabilidade" aria-labelledby="titulo-rastreabilidade" className="home-secao-divisoria">
      <div className="rastreio-cabecalho">
        <span className="hero-eyebrow mono" style={{ marginBottom: '4px' }}>
          Histórico contínuo por caçamba
        </span>
        <h2 id="titulo-rastreabilidade" style={{ margin: '0 0 8px' }}>
          Rastreabilidade do primeiro ao último evento
        </h2>
        <p className="fluxo-detalhe" style={{ maxWidth: '68ch' }}>
          Exemplo ilustrativo do ciclo completo da caçamba <span className="mono">R014</span>: cada pesagem, bloqueio,
          correção de NF e coleta permanece em ordem cronológica para conferência e auditoria.
        </p>
      </div>

      <ol
        ref={listaRef}
        className="rastreio-linha"
        style={{ '--rastreio-progresso': progresso } as React.CSSProperties}
      >
        {EVENTOS_EXEMPLO.map((ev) => (
          <li key={ev.hora} className={`rastreio-item rastreio-item-${ev.estado}`}>
            <span className="rastreio-ponto" aria-hidden="true" />
            <div className="rastreio-conteudo">
              <span className="rastreio-hora mono">{ev.hora}</span>
              <h3 className="rastreio-titulo">{ev.titulo}</h3>
              <p className="rastreio-detalhe">{ev.detalhe}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
