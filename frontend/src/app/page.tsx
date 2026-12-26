import { cookies, headers } from 'next/headers';
import Link from 'next/link';
import { FluxoEditorial, type EtapaFluxo } from '@/components/FluxoEditorial';
import { ResumoOperacaoAnimado } from '@/components/ResumoOperacaoAnimado';
import { SecaoChatConsulta } from '@/components/SecaoChatConsulta';
import { SecaoConviteFinal } from '@/components/SecaoConviteFinal';
import { SecaoOQueImpede } from '@/components/SecaoOQueImpede';
import { SecaoPainelPorDentro } from '@/components/SecaoPainelPorDentro';
import { SecaoPerfis } from '@/components/SecaoPerfis';
import { SecaoRastreabilidade } from '@/components/SecaoRastreabilidade';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal, YardFlowSimbolo } from '@/components/YardFlowMarca';
import { chamarApiServidor, extrairIpCliente, nomeCookieSessao } from '@/lib/api-client';
import { calcularIndicadoresPainel } from '@/lib/dashboard-indicadores';
import type { ResumoDashboard } from '@/lib/tipos';
import { VOCABULARIO } from '@/lib/vocabulario';

const ETAPAS_FLUXO: readonly EtapaFluxo[] = [
  {
    codigo: '01',
    titulo: 'Caçamba vazia no pátio',
    resumo: 'Baia demarcada e tara padrão pronta para expedição',
    detalhe:
      'Cada caçamba entra no ciclo com tipo de recipiente, perfil de uso e tara cadastrada, pronta para sair sem depender de anotações manuais.',
    registros: [
      'Número da caçamba, tipo de recipiente (roll-on ou poliguindaste) e tara padrão em kg',
      'Perfil de uso, baia ou local de pátio e situação inicial disponível',
    ],
    imagem: '/images/fluxo-01-patio.webp',
    alt: 'Caçambas roll-on vazias alinhadas em baias demarcadas no pátio industrial',
    largura: 1600,
    altura: 1000,
  },
  {
    codigo: '02',
    titulo: 'Saída e pesagem',
    resumo: `Vínculo com ${VOCABULARIO.unidadeExternaMin} e conferência na balança`,
    detalhe:
      'O sistema valida compatibilidade de material e proprietário antes da saída e registra o peso bruto rodoviário com cálculo automático do peso líquido.',
    registros: [
      `Vínculo com ${VOCABULARIO.unidadeExternaMin}, material previsto, motorista e data/hora da saída`,
      'Pesagem bruta, desconto automático da tara e cálculo do peso líquido',
      'Autor da operação gravado no histórico imutável',
    ],
    imagem: '/images/fluxo-02-pesagem.webp',
    alt: 'Caminhão poliguindaste com caçamba sobre balança rodoviária industrial',
    largura: 1600,
    altura: 1000,
  },
  {
    codigo: '03',
    titulo: `Estoque em ${VOCABULARIO.unidadeExternaMin}`,
    resumo: 'Posição consolidada por empresa e por material',
    detalhe: `Visualize em segundos quantas caçambas estão em cada ${VOCABULARIO.unidadeExternaMin}, quais números estão em enchimento e o material alocado em cada uma.`,
    registros: [
      `Quantidade ativa por ${VOCABULARIO.unidadeExternaMin} e por material em enchimento`,
      'Tempo de permanência fora do pátio e movimentações internas vinculadas',
    ],
    imagem: '/images/fluxo-03-subcontratada.webp',
    alt: 'Caçamba roll-on com sucata metálica estacionada em frente a galpão industrial',
    largura: 1600,
    altura: 1000,
  },
  {
    codigo: '04',
    titulo: 'Retorno e conferência de NF',
    resumo: 'Bloqueio automático acima da tolerância de peso',
    detalhe:
      'Na volta da carga, o peso aferido é confrontado com o peso líquido da nota fiscal. Divergências acima da tolerância bloqueiam a venda até a correção auditada.',
    registros: [
      'Confronto entre peso líquido aferido e peso informado na NF com divergência percentual',
      'Bloqueio automático para venda acima da tolerância configurada pela empresa',
      'Correção de NF ou estorno sempre com justificativa, responsável e histórico preservado',
    ],
    imagem: '/images/fluxo-04-conferencia.webp',
    alt: 'Cabine de balança industrial com indicador digital e caçamba carregada sobre a plataforma',
    largura: 1600,
    altura: 1000,
  },
];

export default async function HomePage() {
  const token = (await cookies()).get(nomeCookieSessao())?.value;
  let resumoReal: ResumoDashboard | null = null;

  if (token) {
    const res = await chamarApiServidor<ResumoDashboard>('/dashboard/resumo', {
      token,
      ipCliente: extrairIpCliente(await headers()),
    });
    if (res.ok) resumoReal = res.dados;
  }

  const autenticado = resumoReal !== null;
  const indicadoresReais = resumoReal ? calcularIndicadoresPainel(resumoReal) : null;
  const indicadores = {
    total: indicadoresReais ? indicadoresReais.total : 67,
    vazias: indicadoresReais ? indicadoresReais.vazias : 15,
    cheias: indicadoresReais ? indicadoresReais.cheiasLiberadas : 10,
    bloqueadas: indicadoresReais ? indicadoresReais.bloqueadas : 3,
  };

  return (
    <div>
      <section className="hero-full" aria-labelledby="titulo-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-patio.webp"
          alt="Vista aérea de pátio industrial com caçambas roll-on alinhadas em baias"
          width={1600}
          height={1200}
          className="hero-bg"
        />
        <div className="hero-scrim" aria-hidden="true" />

        <header className="hero-header">
          <div className="hero-header-inner">
            <div className="brand">
              <Link
                href="/"
                aria-label="Yard Flow, início"
                style={{ color: '#f4f2ec', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
              >
                <YardFlowLogoHorizontal height={52} style={{ width: 'auto', display: 'block' }} />
              </Link>
              <span
                className="mono"
                style={{ fontSize: '0.75rem', color: 'rgba(244,242,236,0.75)', letterSpacing: '0.06em' }}
              >
                GESTÃO DE PÁTIO
              </span>
            </div>

            <nav className="nav-links" aria-label="Navegação inicial">
              <a href="#fluxo" className="hero-nav-link">
                Fluxo operacional
              </a>
              <Link href="/dashboard" className="hero-nav-link">
                Painel
              </Link>
            </nav>

            <div className="hero-header-acoes">
              <ThemeToggle />
              <Link href={autenticado ? '/dashboard' : '/login'} className="btn-primary">
                {autenticado ? 'Acessar painel' : 'Entrar'}
              </Link>
            </div>
          </div>
        </header>

        <div className="hero-content">
          <div className="hero-text-zone">
            <div>
              <h1 id="titulo-hero" className="hero-title" style={{ color: '#f8f7f3' }}>
                Rastreabilidade total, do pátio à coleta.
              </h1>
              <span className="hero-eyebrow mono" style={{ color: '#fb923c' }}>
                Controle de pátio · Balança · {VOCABULARIO.unidadesExternas}
              </span>
            </div>
            <div className="hero-actions">
              <Link href={autenticado ? '/dashboard' : '/login'} className="btn-primary">
                Acessar painel
              </Link>
              <a href="#fluxo" className="hero-btn-ghost">
                Ver fluxo operacional
              </a>
            </div>
          </div>

          <div className="hero-overlays-inline">
            <div className="overlay-chip mono">
              <span className="overlay-dot" aria-hidden="true" />
              Operação ativa
            </div>
            <div className="overlay-chip mono">Controle de pátio · Pesagem</div>
            <div className="overlay-chip mono" style={{ color: 'var(--warn)', borderColor: 'var(--warn)' }}>
              Conferência
            </div>
          </div>
        </div>
      </section>

      <section className="summary-band" aria-label="Resumo rápido da operação">
        <div className="shell" style={{ paddingTop: '32px', paddingBottom: '32px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '12px',
            }}
          >
            <span className="mono summary-band-eyebrow">
              {autenticado ? 'Resumo em tempo real da operação' : 'Indicadores de exemplo · entre para ver seus dados'}
            </span>
            <Link href={autenticado ? '/dashboard' : '/login'} className="mono summary-band-link">
              {autenticado ? 'Abrir painel completo →' : 'Entrar no painel →'}
            </Link>
          </div>

          <ResumoOperacaoAnimado indicadores={indicadores} />

          <p className="summary-highlight">
            Controle saídas para {VOCABULARIO.unidadesExternasMin}, pesagem rodoviária, divergência de nota fiscal com
            bloqueio automático e histórico completo de movimentações em uma fonte única, reduzindo controles espalhados
            em planilhas.
          </p>
        </div>
      </section>

      <div className="shell" style={{ paddingTop: '40px' }}>
        <main>
          <section
            id="fluxo"
            aria-labelledby="titulo-fluxo"
            style={{ paddingTop: '8px', paddingBottom: '40px', scrollMarginTop: '24px' }}
          >
            <div style={{ marginBottom: '24px' }}>
              <span className="hero-eyebrow mono" style={{ marginBottom: '4px' }}>
                Ciclo operacional auditável
              </span>
              <h2 id="titulo-fluxo" style={{ margin: 0 }}>
                Fluxo em 4 etapas controladas
              </h2>
            </div>

            <FluxoEditorial etapas={ETAPAS_FLUXO} />
          </section>

          <SecaoChatConsulta />
          <SecaoOQueImpede />
          <SecaoPerfis />
          <SecaoRastreabilidade />
          <SecaoPainelPorDentro />
          <SecaoConviteFinal autenticado={autenticado} />
        </main>

        <footer
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: '16px',
            paddingBottom: '56px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            fontSize: '0.8125rem',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
            <Link
              href="/"
              aria-label="Yard Flow, voltar ao início"
              style={{ color: 'var(--text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            >
              <YardFlowSimbolo height={38} aria-hidden="true" style={{ width: 'auto', display: 'block' }} />
            </Link>
            <span className="mono">YARD FLOW · Controle operacional de caçambas e pátio</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <Link href="/privacidade" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
              Privacidade
            </Link>
            <Link href="/termos" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
              Termos de uso
            </Link>
            <span>
              Foto do tablet:{' '}
              <a href="https://www.magnific.com" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                Designed by Magnific
              </a>
            </span>
            <Link href={autenticado ? '/dashboard' : '/login'} style={{ color: 'var(--text)', textDecoration: 'none' }}>
              {autenticado ? 'Ir para o painel operacional' : 'Acessar área operacional'}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
