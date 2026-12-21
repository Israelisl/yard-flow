import Link from 'next/link';

export function SecaoConviteFinal({ autenticado }: { autenticado: boolean }) {
  return (
    <section aria-labelledby="titulo-convite-final" className="convite-final">
      <div className="convite-final-texto">
        <span className="hero-eyebrow mono" style={{ marginBottom: '6px' }}>
          Pronto para operar
        </span>
        <h2 id="titulo-convite-final" style={{ margin: '0 0 8px' }}>
          Leve o controle do pátio para uma rotina sem retrabalho
        </h2>
        <p className="fluxo-detalhe" style={{ maxWidth: '60ch' }}>
          Acesse o painel operacional para acompanhar caçambas, balança, conferência de notas fiscais e programações de
          coleta em um só lugar.
        </p>
      </div>
      <div className="convite-final-acoes">
        <Link href={autenticado ? '/dashboard' : '/login'} className="btn-primary">
          {autenticado ? 'Abrir painel operacional' : 'Acessar painel'}
        </Link>
        <a href="#fluxo" className="btn-secondary">
          Rever etapas do fluxo
        </a>
      </div>
    </section>
  );
}
