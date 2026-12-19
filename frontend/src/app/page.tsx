export default function HomePage() {
  return (
    <main className="shell">
      <header className="header-bar">
        <div className="brand">
          <span className="brand-name">Yard Flow</span>
          <span className="brand-tag mono">yard-flow-web</span>
        </div>
        <span className="badge badge-ok">Design System v1</span>
      </header>

      <section className="card" aria-labelledby="titulo-operacao">
        <h1 id="titulo-operacao" style={{ marginTop: 0, fontSize: '1.75rem', lineHeight: 1.2 }}>
          Controle operacional de caçambas
        </h1>
        <p style={{ color: 'var(--text-muted)', maxWidth: '62ch' }}>
          Fundação visual e de segurança do frontend conectada à <span className="mono">yard-flow-api</span> via BFF
          com sessão em cookie <span className="mono">HttpOnly</span> e cabeçalhos CSP restritos.
        </p>

        <div className="grid-status">
          <article className="card">
            <span className="badge badge-ok">Disponível</span>
            <p className="mono" style={{ fontSize: '1.5rem', fontWeight: 600, margin: '12px 0 4px' }}>
              R001
            </p>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Vazia no pátio · Tara <span className="mono">2.400,00 kg</span>
            </p>
          </article>

          <article className="card">
            <span className="badge badge-info">Em enchimento</span>
            <p className="mono" style={{ fontSize: '1.5rem', fontWeight: 600, margin: '12px 0 4px' }}>
              R010
            </p>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Subcontratada 1 · Material 1
            </p>
          </article>

          <article className="card">
            <span className="badge badge-warn">NF pendente</span>
            <p className="mono" style={{ fontSize: '1.5rem', fontWeight: 600, margin: '12px 0 4px' }}>
              R020
            </p>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Venda registrada · Líquido <span className="mono">10.000,00 kg</span>
            </p>
          </article>

          <article className="card">
            <span className="badge badge-danger">Bloqueada</span>
            <p className="mono" style={{ fontSize: '1.5rem', fontWeight: 600, margin: '12px 0 4px' }}>
              R025
            </p>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Divergência <span className="mono">6,40%</span> acima da tolerância
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
