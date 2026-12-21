export function SecaoPainelPorDentro() {
  return (
    <section id="painel-por-dentro" aria-labelledby="titulo-painel-dentro" className="home-secao-divisoria">
      <div style={{ marginBottom: '24px' }}>
        <span className="hero-eyebrow mono" style={{ marginBottom: '4px' }}>
          Visão consolidada do pátio
        </span>
        <h2 id="titulo-painel-dentro" style={{ margin: '0 0 8px' }}>
          O painel por dentro
        </h2>
        <p className="fluxo-detalhe" style={{ maxWidth: '66ch' }}>
          Totais de pátio, caçambas prontas para venda, bloqueios por divergência de NF e estoque em unidades externas
          na mesma tela, prontos para a rotina diária.
        </p>
      </div>

      <figure className="painel-dentro-moldura">
        <div className="midia-moldura-print painel-dentro-desloca">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/print-dashboard-painel.webp"
            alt="Captura do painel operacional do Yard Flow exibindo indicadores de caçambas e estoque em unidades externas com dados de demonstração"
            width={1344}
            height={756}
            loading="lazy"
          />
        </div>
        <figcaption className="mono midia-legenda">
          Interface operacional com dados de demonstração · Indicadores e unidades externas
        </figcaption>
      </figure>
    </section>
  );
}
