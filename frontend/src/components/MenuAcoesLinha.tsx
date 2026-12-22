'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

export interface ItemMenuAcao {
  label: string;
  onClick?: () => void;
  href?: string;
  perigo?: boolean;
  desabilitado?: boolean;
}

export function MenuAcoesLinha({
  ariaLabel,
  itens,
}: {
  ariaLabel: string;
  itens: ItemMenuAcao[];
}) {
  const menuId = useId();
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState<{ top?: string; bottom?: string; right: string } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;

    function aoClicarFora(evento: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(evento.target as Node)) {
        setAberto(false);
      }
    }

    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        setAberto(false);
        btnRef.current?.focus();
      }
    }

    function aoRolar() {
      setAberto(false);
    }

    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    window.addEventListener('scroll', aoRolar, true);
    window.addEventListener('resize', aoRolar);
    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('scroll', aoRolar, true);
      window.removeEventListener('resize', aoRolar);
    };
  }, [aberto]);

  function alternar() {
    if (!aberto && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const painel = painelRef.current;
      let altura = 0;
      if (painel) {
        // escondido, o painel mede zero
        painel.hidden = false;
        altura = painel.offsetHeight + 4;
        painel.hidden = true;
      }
      // rolar fecha o menu: abrir além da janela o deixaria inalcançável
      const paraCima = rect.bottom + altura > window.innerHeight && rect.top >= altura;
      setPosicao({
        ...(paraCima ? { bottom: `${window.innerHeight - rect.top + 4}px` } : { top: `${rect.bottom + 4}px` }),
        right: `${Math.max(8, window.innerWidth - rect.right)}px`,
      });
    }
    setAberto((atual) => !atual);
  }

  return (
    <div className="linha-menu-wrap" ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className={aberto ? 'btn-menu-linha btn-menu-linha-ativo' : 'btn-menu-linha'}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={menuId}
        onClick={alternar}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="19" r="2" />
        </svg>
      </button>

      <div
        ref={painelRef}
        id={menuId}
        role="menu"
        className="linha-menu"
        hidden={!aberto}
        style={posicao ? { position: 'fixed', top: 'auto', ...posicao } : undefined}
      >
        {itens.map((item) => {
          const classe = item.perigo ? 'linha-menu-item linha-menu-item-perigo' : 'linha-menu-item';
          if (item.href) {
            return (
              <Link
                key={item.label}
                href={item.href}
                role="menuitem"
                className={classe}
                onClick={() => setAberto(false)}
              >
                {item.label}
              </Link>
            );
          }
          return (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={classe}
              disabled={item.desabilitado}
              onClick={() => {
                setAberto(false);
                // a janela que abrir devolve o foco para cá ao fechar
                btnRef.current?.focus();
                item.onClick?.();
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
