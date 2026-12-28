'use client';

import { useEffect, useRef, useState } from 'react';

interface PerfilResumo {
  codigo: string;
  nome: string;
  descricao: string;
  escopo: string;
  imagem: string;
  alt: string;
}

const PERFIS_OPERACIONAIS: readonly PerfilResumo[] = [
  {
    codigo: 'ADMIN',
    nome: 'Administrador',
    descricao: 'Configura a operação da empresa, gerencia usuários e define tolerância de peso e rótulos internos.',
    escopo: 'Gestão completa da empresa',
    imagem: '/images/perfil-admin.webp',
    alt: 'Gestor industrial segurando tablet com o painel operacional do Yard Flow aberto em tela',
  },
  {
    codigo: 'CONTROLE',
    nome: 'Controle e balança',
    descricao:
      'Acompanha pesagens, corrige divergências de NF, libera bloqueios, realiza estornos e exporta relatórios.',
    escopo: 'Conferência, estorno e exportação',
    imagem: '/images/perfil-controle.webp',
    alt: 'Posto de conferência de balança rodoviária com indicador digital de peso e prancheta de conferência de NF',
  },
  {
    codigo: 'LOGISTICA',
    nome: 'Logística e pátio',
    descricao: 'Registra saídas, retornos, movimentações internas, vendas/coletas e preenchimento de NF pendente.',
    escopo: 'Movimentação sem editar histórico',
    imagem: '/images/perfil-logistica.webp',
    alt: 'Caçamba roll-on industrial posicionada em pátio diante de galpão metálico',
  },
  {
    codigo: 'AUDITOR',
    nome: 'Auditor',
    descricao:
      'Consulta painel, histórico, relatórios e chat operacional em modo somente leitura, sem alterar registros.',
    escopo: 'Leitura e acompanhamento',
    imagem: '/images/perfil-auditor.webp',
    alt: 'Mesa de acompanhamento com notebook exibindo a lista de caçambas do Yard Flow e relatórios impressos, voltada para o pátio industrial',
  },
];

export function SecaoPerfis() {
  const [visiveis, setVisiveis] = useState<Record<string, boolean>>({});
  const refs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const codigo = (entry.target as HTMLElement).dataset.perfilCodigo;
          if (codigo) {
            setVisiveis((prev) => (prev[codigo] ? prev : { ...prev, [codigo]: true }));
          }
        }
      },
      { threshold: 0.25 },
    );

    for (const el of refs.current) {
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <section id="perfis" aria-labelledby="titulo-perfis" className="home-secao-divisoria">
      <div style={{ marginBottom: '28px' }}>
        <span className="hero-eyebrow mono" style={{ marginBottom: '4px' }}>
          Responsabilidades claras
        </span>
        <h2 id="titulo-perfis" style={{ margin: 0 }}>
          Quatro perfis alinhados à rotina
        </h2>
      </div>

      <div className="perfis-lista">
        {PERFIS_OPERACIONAIS.map((perfil, idx) => {
          const invertida = idx % 2 === 1;
          const visivel = Boolean(visiveis[perfil.codigo]);
          const classeDirecao = invertida ? 'perfil-foto-esquerda' : 'perfil-foto-direita';

          return (
            <article
              key={perfil.codigo}
              ref={(el) => {
                refs.current[idx] = el;
              }}
              tabIndex={0}
              data-perfil-codigo={perfil.codigo}
              className={invertida ? 'perfil-linha perfil-linha-invertida' : 'perfil-linha'}
            >
              <div className="perfil-texto">
                <span className="perfil-codigo mono">
                  0{idx + 1} · {perfil.codigo}
                </span>
                <h3 className="perfil-titulo">{perfil.nome}</h3>
                <p className="perfil-desc">{perfil.descricao}</p>
                <span className="perfil-escopo mono">{perfil.escopo}</span>
                <span className="perfil-sublinhado" aria-hidden="true" />
              </div>

              <figure className="perfil-midia">
                <div className="perfil-midia-moldura">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={perfil.imagem}
                    alt={perfil.alt}
                    width={1200}
                    height={750}
                    loading="lazy"
                    className={
                      visivel ? `perfil-foto ${classeDirecao} perfil-foto-visivel` : `perfil-foto ${classeDirecao}`
                    }
                  />
                </div>
              </figure>
            </article>
          );
        })}
      </div>
    </section>
  );
}
