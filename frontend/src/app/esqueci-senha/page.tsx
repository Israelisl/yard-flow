'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';

export default function EsqueciSenhaPage() {
  const [codigoEmpresa, setCodigoEmpresa] = useState('');
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const resposta = await fetch('/api/sessao/esqueci-senha', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigoEmpresa: codigoEmpresa.trim().toLowerCase(), email: email.trim() }),
      });
      const dados = (await resposta.json().catch(() => null)) as { message?: string } | null;
      if (!resposta.ok) {
        setErro(dados?.message ?? 'Não foi possível enviar o pedido. Tente novamente.');
        return;
      }
      setEnviado(dados?.message ?? 'Se os dados estiverem corretos, o pedido foi enviado.');
    } catch {
      setErro('Sem conexão com o servidor. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="shell" style={{ maxWidth: '460px', paddingTop: '64px' }}>
      <section
        className="card"
        aria-labelledby="titulo-esqueci"
        style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link
            href="/"
            aria-label="Yard Flow, voltar ao início"
            style={{ color: 'var(--text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
          >
            <YardFlowLogoHorizontal height={34} style={{ width: 'auto', display: 'block' }} />
          </Link>
          <ThemeToggle />
        </div>

        <h1 id="titulo-esqueci" style={{ margin: 0, fontSize: '1.5rem' }}>
          Esqueci a senha
        </h1>

        {enviado ? (
          <>
            <div className="alert alert-ok" role="status" style={{ marginBottom: 0 }}>
              {enviado}
            </div>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Fale com o administrador da sua empresa: é ele quem entrega a senha temporária. Se você é o administrador, o
              suporte entra em contato para confirmar sua identidade.
            </p>
          </>
        ) : (
          <>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              O pedido vai para o administrador da sua empresa. Sua senha atual continua valendo até ele gerar uma nova.
            </p>
            {/* post: se o JavaScript não carregar, o envio nativo não põe o e-mail na URL */}
            <form method="post" onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="field">
                <label htmlFor="codigoEmpresa">Código da empresa</label>
                <input
                  id="codigoEmpresa"
                  name="codigoEmpresa"
                  autoComplete="organization"
                  required
                  maxLength={50}
                  value={codigoEmpresa}
                  onChange={(e) => setCodigoEmpresa(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="email">E-mail</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  maxLength={150}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {erro ? (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
                  {erro}
                </div>
              ) : null}
              <button type="submit" className="btn-primary" disabled={enviando}>
                {enviando ? 'Enviando...' : 'Pedir nova senha'}
              </button>
            </form>
          </>
        )}

        <Link href="/login">Voltar para o login</Link>
      </section>
    </main>
  );
}
