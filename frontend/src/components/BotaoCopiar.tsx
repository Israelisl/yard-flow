'use client';

import { useState } from 'react';

/** Copia e diz o resultado: em HTTP ou com permissão negada o navegador não copia nada. */
export function BotaoCopiar({ texto, rotulo, autoFocus }: { texto: string; rotulo: string; autoFocus?: boolean }) {
  const [aviso, setAviso] = useState('');

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso('Copiado.');
    } catch {
      setAviso('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  }

  return (
    <>
      <button type="button" className="btn-secondary" autoFocus={autoFocus} onClick={copiar}>
        {rotulo}
      </button>
      <span role="status" style={{ alignSelf: 'center', fontSize: '0.875rem' }}>
        {aviso}
      </span>
    </>
  );
}
