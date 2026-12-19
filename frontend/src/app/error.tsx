'use client';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="shell" style={{ maxWidth: '520px', paddingTop: '64px' }}>
      <section className="card" role="alert">
        <span className="badge badge-danger">Erro inesperado</span>
        <h1 style={{ marginTop: '12px' }}>Algo deu errado ao carregar esta tela</h1>
        <p style={{ color: 'var(--text-muted)' }}>
          Nenhuma operação parcial foi confirmada. Tente recarregar a página.
        </p>
        <button type="button" className="btn-primary" onClick={reset}>
          Tentar novamente
        </button>
      </section>
    </main>
  );
}
