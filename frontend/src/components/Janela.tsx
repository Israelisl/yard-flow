'use client';

import { useLayoutEffect, useRef } from 'react';

/** Janela modal nativa: o navegador prende o foco nela, trata o Esc e devolve o foco a quem abriu. */
export function Janela({
  rotulo,
  larguraMaxima = '560px',
  aoFechar,
  fecharAoClicarFora = false,
  children,
}: {
  rotulo: string;
  larguraMaxima?: string;
  aoFechar: () => void;
  /** Só em janela de confirmação: com formulário, o clique fora perderia o que foi digitado. */
  fecharAoClicarFora?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  // layout effect: precisa fechar antes de sair da página, senão o foco não volta
  useLayoutEffect(() => {
    const janela = ref.current;
    janela?.showModal();
    return () => janela?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={rotulo}
      className="modal-janela"
      style={{ maxWidth: larguraMaxima }}
      onCancel={(e) => {
        e.preventDefault();
        aoFechar();
      }}
      onClose={() => {
        // o navegador pode fechar sem passar por onCancel no segundo Esc seguido
        if (!ref.current?.open) aoFechar();
      }}
      onClick={(e) => {
        if (fecharAoClicarFora && e.target === e.currentTarget) aoFechar();
      }}
    >
      <div className="card modal-card">{children}</div>
    </dialog>
  );
}
