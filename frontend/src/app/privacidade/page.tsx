import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';
import { REGISTRO_COOKIES_E_STORAGE } from '@/lib/registro-cookies-storage';

export const metadata: Metadata = {
  title: 'Política de Privacidade',
  description: 'Política de privacidade e tratamento de dados do Yard Flow (minuta sujeita a revisão jurídica).',
};

// lê o contato a cada acesso: na build do Docker a variável ainda não existe
export const dynamic = 'force-dynamic';

export default function PrivacidadePage() {
  const contatoEmail = process.env.CONTATO_PRIVACIDADE_EMAIL?.trim() || '[DEFINIR EM CONTATO_PRIVACIDADE_EMAIL]';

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
          <h1 style={{ margin: '12px 0 6px' }}>Política de Privacidade</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Este documento descreve como o Yard Flow trata dados pessoais vinculados ao uso operacional da plataforma.
          </p>
        </div>

        <section>
          <h2>1. Quem opera a plataforma</h2>
          <p>
            O Yard Flow é operado pela equipe responsável pela plataforma em nome das empresas contratantes. No modelo
            corporativo, cada empresa cliente define os dados operacionais registrados por sua equipe, atuando o Yard
            Flow no tratamento técnico necessário para prestação do serviço.
          </p>
        </section>

        <section>
          <h2>2. Dados tratados e finalidades</h2>
          <ul>
            <li>
              <strong>Identificação e acesso de usuários:</strong> nome, e-mail profissional e perfil de acesso, usados
              para autenticar a equipe, aplicar permissões por função e registrar quem executou cada operação.
            </li>
            <li>
              <strong>Registros operacionais de pátio e transporte:</strong> movimentações de caçambas, pesagens,
              números de nota fiscal, justificativas e nome de motorista informado na rotina operacional, usados para
              rastreabilidade, conferência e histórico auditável.
            </li>
            <li>
              <strong>Atendimento e feedback:</strong> mensagens enviadas pelos canais de suporte e feedback para
              análise de problemas e melhoria do produto.
            </li>
          </ul>
        </section>

        <section>
          <h2>3. Retenção e descarte</h2>
          <ul>
            <li>
              <strong>Logs operacionais:</strong> mantidos por até <strong>90 dias</strong> para diagnóstico e
              rastreabilidade técnica.
            </li>
            <li>
              <strong>Cópias de segurança (backups):</strong> cifradas e usadas só para recuperar o sistema em caso de
              falha. O prazo de guarda é combinado em contrato com cada empresa e pode ser pedido pelo contato da seção
              7.
            </li>
            <li>
              <strong>Dados operacionais e fiscais:</strong> mantidos enquanto durar o contrato com a empresa cliente e
              conforme os prazos legais aplicáveis, com encerramento ou anonimização mediante solicitação formal.
            </li>
          </ul>
        </section>

        <section>
          <h2>4. Direitos do titular (art. 18 da LGPD)</h2>
          <p>
            Nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018), o titular pode solicitar confirmação de
            tratamento, acesso, correção de dados incompletos ou desatualizados, anonimização, bloqueio, eliminação ou
            informações sobre compartilhamento. Quando o pedido estiver ligado a uma empresa contratante, o atendimento
            é coordenado com o administrador responsável daquela empresa.
          </p>
        </section>

        <section>
          <h2>5. Cookies e armazenamento no navegador</h2>
          <p>
            Não utilizamos cookies de publicidade nem rastreamento comportamental de terceiros. Os únicos itens gravados
            no navegador são os listados abaixo:
          </p>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Chave</th>
                  <th>Finalidade</th>
                  <th>Retenção</th>
                </tr>
              </thead>
              <tbody>
                {REGISTRO_COOKIES_E_STORAGE.map((item) => (
                  <tr key={`${item.tipo}-${item.chave}`}>
                    <td className="mono">{item.tipo}</td>
                    <td className="mono">{item.chave}</td>
                    <td>{item.finalidade}</td>
                    <td>{item.retencao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>6. Proteção das informações e incidentes (art. 48)</h2>
          <p>
            Adotamos controles organizacionais e técnicos compatíveis com o porte da operação para restringir o acesso
            aos dados de cada empresa, preservar a integridade dos registros e acompanhar eventos anômalos. Caso ocorra
            incidente de segurança que possa acarretar risco ou dano relevante aos titulares, a empresa contratante será
            comunicada em prazo razoável para avaliação e comunicação à autoridade competente e aos afetados, conforme o
            art. 48 da LGPD.
          </p>
        </section>

        <section>
          <h2>7. Contato para privacidade</h2>
          <p>
            Solicitações, dúvidas ou exercício de direitos relacionados a dados pessoais podem ser enviados para:{' '}
            <span className="mono">{contatoEmail}</span>.
          </p>
        </section>
      </main>
    </div>
  );
}
