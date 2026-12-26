'use client';

import { useState } from 'react';

export function CampoSenha({
  rotulo,
  ...campo
}: { rotulo: string; id: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="field">
      <label htmlFor={campo.id}>{rotulo}</label>
      <div className="campo-senha">
        <input {...campo} type={visivel ? 'text' : 'password'} required />
        <button
          type="button"
          aria-label={`Mostrar ${rotulo.toLowerCase()}`}
          aria-pressed={visivel}
          aria-controls={campo.id}
          onClick={() => setVisivel((v) => !v)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
            {visivel ? <path d="M3 3l18 18" /> : null}
          </svg>
        </button>
      </div>
    </div>
  );
}
