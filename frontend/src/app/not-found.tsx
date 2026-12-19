import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="shell" style={{ maxWidth: '520px', paddingTop: '64px' }}>
      <section className="card">
        <span className="badge badge-warn mono">404</span>
        <h1 style={{ marginTop: '12px' }}>Página não encontrada</h1>
        <p style={{ color: 'var(--text-muted)' }}>
          O endereço acessado não existe ou foi movido. Volte para o painel principal.
        </p>
        <Link href="/dashboard" className="btn-primary">
          Ir para o painel
        </Link>
      </section>
    </main>
  );
}
