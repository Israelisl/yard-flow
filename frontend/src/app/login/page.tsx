'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';
import { sanitizarRetornoLogin } from '@/lib/proxy-allowlist';

const AVISOS = new Map([
  ['expirada', 'Sua sessão terminou. Entre de novo para continuar de onde parou.'],
  [
    'saida-incompleta',
    'Você saiu, mas o servidor não confirmou o encerramento da sessão. Se este aparelho não é seu, entre de novo e troque a senha: isso encerra as outras sessões.',
  ],
]);

function FormularioLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const aviso = AVISOS.get(params.get('motivo') ?? '');
  const [codigoEmpresa, setCodigoEmpresa] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!codigoEmpresa.trim() || !email.trim() || !senha) {
      setErro('Informe o código da empresa, seu e-mail e sua senha.');
      return;
    }

    setEnviando(true);
    try {
      const resposta = await fetch('/api/sessao/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          codigoEmpresa: codigoEmpresa.trim().toLowerCase(),
          email: email.trim(),
          senha,
        }),
      });
      const dados = (await resposta.json().catch(() => null)) as { message?: string } | null;
      if (!resposta.ok) {
        setErro(dados?.message ?? 'Não foi possível entrar. Confira seus dados.');
        return;
      }
      const destino = sanitizarRetornoLogin(params.get('retorno'));
      router.replace(destino);
      router.refresh();
    } catch {
      setErro('Sem conexão com o servidor. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="shell" style={{ maxWidth: '460px', paddingTop: '64px' }}>
      <section className="card" aria-labelledby="titulo-login">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '16px',
          }}
        >
          <div className="brand" style={{ color: 'var(--text)' }}>
            <Link
              href="/"
              aria-label="Yard Flow, voltar ao início"
              style={{ color: 'inherit', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            >
              <YardFlowLogoHorizontal height={34} style={{ width: 'auto', display: 'block' }} />
            </Link>
            <span className="brand-tag mono">Acesso operacional</span>
          </div>
          <ThemeToggle />
        </div>

        <h1 id="titulo-login" style={{ marginTop: 0, fontSize: '1.5rem' }}>
          Entrar no sistema
        </h1>

        {aviso && !erro ? (
          <div className="alert alert-warn" role="status">
            {aviso}
          </div>
        ) : null}
        {erro ? (
          <div className="alert alert-danger" role="alert">
            {erro}
          </div>
        ) : null}

        {/* post: se o JavaScript não carregar, o envio nativo não põe a senha na URL */}
        <form method="post" onSubmit={enviar} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="field">
            <label htmlFor="codigoEmpresa">Código da empresa</label>
            <input
              id="codigoEmpresa"
              name="codigoEmpresa"
              type="text"
              autoComplete="organization"
              placeholder="Ex.: demo"
              required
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
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="senha">Senha</label>
            <input
              id="senha"
              name="senha"
              type="password"
              autoComplete="current-password"
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          </div>

          <button type="submit" className="btn-primary" disabled={enviando}>
            {enviando ? 'Entrando...' : 'Entrar'}
          </button>
          <Link href="/esqueci-senha" style={{ alignSelf: 'center' }}>
            Esqueci a senha
          </Link>
        </form>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="shell">Carregando...</main>}>
      <FormularioLogin />
    </Suspense>
  );
}
