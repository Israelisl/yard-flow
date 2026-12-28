import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';

export const metadata: Metadata = {
  title: 'Termos de Uso',
  description: 'Termos de uso do Yard Flow (minuta sujeita a revisão jurídica).',
};

// lê o foro a cada acesso: na build do Docker a variável ainda não existe
export const dynamic = 'force-dynamic';

export default function TermosPage() {
  const foro = process.env.FORO_COMARCA?.trim() || '[DEFINIR EM FORO_COMARCA]';

  return (
    <div className="shell" style={{ maxWidth: '860px' }}>
      <header className="header-bar">
        <Link
          href="/"
          aria-label="Yard Flow, voltar ao início"
          style={{ color: 'var(--text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
        >
          <YardFlowLogoHorizontal height={32} style={{ width: 'auto', display: 'block' }} />
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <ThemeToggle />
          <Link href="/" className="btn-secondary">
            Voltar ao início
          </Link>
        </div>
      </header>

      <main className="card" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div>
          <span className="badge badge-warn mono">Minuta sujeita a revisão jurídica · v1.0 · 21/12/2026</span>
          <h1 style={{ margin: '12px 0 6px' }}>Termos de Uso</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Condições gerais de utilização do software operacional Yard Flow.
          </p>
        </div>

        <section>
          <h2>1. Objeto</h2>
          <p>
            O Yard Flow disponibiliza ferramenta web para controle operacional de caçambas, movimentações de pátio,
            unidades externas, programação de coletas e consultas em modo de leitura.
          </p>
        </section>

        <section>
          <h2>2. Escopo de pesagem e notas fiscais</h2>
          <p>
            O sistema apenas registra os dados de pesagem e de nota fiscal informados pela equipe da empresa contratante
            para fins de conferência interna e bloqueio operacional. O Yard Flow não emite documentos fiscais
            eletrônicos, não substitui sistemas contábeis ou fiscais e não valida obrigações tributárias junto a órgãos
            públicos.
          </p>
        </section>

        <section>
          <h2>3. Responsabilidades e uso aceitável</h2>
          <ul>
            <li>
              A empresa contratante é responsável pela veracidade dos dados cadastrados, pela gestão dos perfis de sua
              equipe e pela guarda das credenciais de acesso.
            </li>
            <li>
              É proibido utilizar a plataforma para fins ilícitos, tentar contornar restrições de acesso, inserir código
              malicioso ou sobrecarregar intencionalmente o serviço.
            </li>
          </ul>
        </section>

        <section>
          <h2>4. Disponibilidade e limitação de responsabilidade</h2>
          <p>
            O serviço é fornecido conforme disponibilidade operacional, sem garantia de funcionamento ininterrupto ou
            livre de manutenções programadas. Salvo disposição legal imperativa em sentido contrário, o operador não
            responde por lucros cessantes, decisões comerciais tomadas com base em dados lançados incorretamente ou
            falhas causadas por terceiros e infraestrutura externa.
          </p>
        </section>

        <section>
          <h2>5. Lei aplicável e foro</h2>
          <p>
            Estes termos são regidos pelas leis da República Federativa do Brasil (
            <strong>[LEI APLICÁVEL: REVISAR]</strong>
            ), ficando eleito o foro da comarca de <strong>{foro}</strong> para dirimir eventuais controvérsias.
          </p>
        </section>

        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
          Consulte também a <Link href="/privacidade">Política de Privacidade</Link>.
        </p>
      </main>
    </div>
  );
}
