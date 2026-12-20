'use client';

import { useEffect, useState } from 'react';

type Tema = 'light' | 'dark';
const CHAVE_TEMA = 'yard_flow_tema';

function aplicarTemaNoDocumento(tema: Tema) {
  document.documentElement.setAttribute('data-theme', tema);
}

export function ThemeToggle() {
  const [tema, setTema] = useState<Tema>('light');

  useEffect(() => {
    const salvo = window.localStorage.getItem(CHAVE_TEMA);
    const inicial: Tema =
      salvo === 'light' || salvo === 'dark'
        ? salvo
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    aplicarTemaNoDocumento(inicial);
    queueMicrotask(() => setTema(inicial));
  }, []);

  function selecionar(novo: Tema) {
    setTema(novo);
    aplicarTemaNoDocumento(novo);
    window.localStorage.setItem(CHAVE_TEMA, novo);
  }

  return (
    <div className="theme-toggle" role="group" aria-label="Alternar tema">
      <button
        type="button"
        className={tema === 'light' ? 'theme-btn theme-btn-ativo' : 'theme-btn'}
        aria-label="Tema claro"
        aria-pressed={tema === 'light'}
        onClick={() => selecionar('light')}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      </button>
      <button
        type="button"
        className={tema === 'dark' ? 'theme-btn theme-btn-ativo' : 'theme-btn'}
        aria-label="Tema escuro"
        aria-pressed={tema === 'dark'}
        onClick={() => selecionar('dark')}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      </button>
    </div>
  );
}
