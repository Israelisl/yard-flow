'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';
import { chamarProxyCliente } from '@/lib/erros-api';
import type { Usuario } from '@/lib/tipos';

function CampoSenha({ rotulo, ...campo }: { rotulo: string; id: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="field">
      <label htmlFor={campo.id}>{rotulo}</label>
      <div className="campo-senha">
        <input {...campo} type={visivel ? 'text' : 'password'} required />
        <button
          type="button"
          aria-label={`Mostrar ${rotulo.toLowerCase()}`}
          aria-pressed={visivel}
          aria-controls={campo.id}
          onClick={() => setVisivel((v) => !v)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
            {visivel ? <path d="M3 3l18 18" /> : null}
          </svg>
        </button>
      </div>
    </div>
  );
}

export function PrimeiroAcessoFluxo({ usuarioInicial }: { usuarioInicial: Usuario }) {
  const router = useRouter();
  const [usuario, setUsuario] = useState<Usuario>(usuarioInicial);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmacaoSenha, setConfirmacaoSenha] = useState('');

  const [segredoMfa, setSegredoMfa] = useState<{ segredo: string; otpauthUri: string } | null>(null);
  const [codigosRecuperacao, setCodigosRecuperacao] = useState<string[] | null>(null);
  const [codigoTotp, setCodigoTotp] = useState('');
  const [usarRecuperacao, setUsarRecuperacao] = useState(false);
  const [codigoRecuperacao, setCodigoRecuperacao] = useState('');

  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function atualizarEstadoUsuario() {
    const res = await fetch('/api/sessao/me', { cache: 'no-store' });
    if (!res.ok) {
      router.replace('/login');
      return null;
    }
    const dados = (await res.json()) as { usuario?: Usuario } & Usuario;
    const atualizado = dados.usuario ?? dados;
    setUsuario(atualizado);
    return atualizado;
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    if (novaSenha.length < 12) {
      setErro('A nova senha deve ter pelo menos 12 caracteres.');
      return;
    }
    if (novaSenha !== confirmacaoSenha) {
      setErro('A confirmação da nova senha não confere.');
      return;
    }
    setEnviando(true);
    try {
      const res = await fetch('/api/sessao/trocar-senha', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ senhaAtual, novaSenha }),
      });
      const payload = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setErro(payload?.message ?? 'Não foi possível atualizar a senha.');
        return;
      }
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmacaoSenha('');
      const atualizado = await atualizarEstadoUsuario();
      if (atualizado && !atualizado.trocaSenhaObrigatoria && !atualizado.mfaPendente) {
        router.replace('/dashboard');
        router.refresh();
      } else {
        setAviso('Senha atualizada. Conclua a verificação de dois fatores abaixo.');
      }
    } finally {
      setEnviando(false);
    }
  }

  async function iniciarCadastroMfa() {
    setErro(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{ segredo: string; otpauthUri: string }>('/auth/mfa/iniciar', {
      metodo: 'POST',
    });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setSegredoMfa(res.dados);
  }

  async function confirmarCadastroMfa(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{ codigosRecuperacao: string[] }>('/auth/mfa/confirmar', {
      metodo: 'POST',
      corpo: { codigo: codigoTotp.trim() },
    });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setCodigosRecuperacao(res.dados.codigosRecuperacao);
    setCodigoTotp('');
  }

  async function verificarMfa(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const res = usarRecuperacao
      ? await chamarProxyCliente('/auth/mfa/recuperar', {
          metodo: 'POST',
          corpo: { codigoRecuperacao: codigoRecuperacao.trim() },
        })
      : await chamarProxyCliente('/auth/mfa/verificar', {
          metodo: 'POST',
          corpo: { codigo: codigoTotp.trim() },
        });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    router.replace('/dashboard');
    router.refresh();
  }

  async function sair() {
    await fetch('/api/sessao/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  }

  const avisoErro = erro ? (
    <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
      {erro}
    </div>
  ) : null;

  return (
    <main className="shell" style={{ maxWidth: '520px', paddingTop: '48px' }}>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <Link
            href="/"
            aria-label="Yard Flow, voltar ao início"
            style={{ color: 'var(--text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
          >
            <YardFlowLogoHorizontal height={32} style={{ width: 'auto', display: 'block' }} />
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ThemeToggle />
            <button type="button" className="btn-secondary" onClick={sair}>
              Sair
            </button>
          </div>
        </div>

        <p className="mono" style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
          {usuario.nome} · {usuario.perfil}
        </p>

        {usuario.trocaSenhaObrigatoria ? null : avisoErro}

        {aviso ? (
          <div className="alert alert-ok" role="status">
            {aviso}
          </div>
        ) : null}

        {usuario.trocaSenhaObrigatoria ? (
          <form onSubmit={trocarSenha} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Definir nova senha</h1>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Sua conta está com senha temporária. Cadastre uma senha definitiva de pelo menos 12 caracteres para
              continuar.
            </p>
            <CampoSenha
              id="senhaAtual"
              rotulo="Senha temporária atual"
              autoComplete="current-password"
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
            />
            <CampoSenha
              id="novaSenha"
              rotulo="Nova senha (mínimo 12 caracteres)"
              autoComplete="new-password"
              minLength={12}
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
            />
            <CampoSenha
              id="confirmacaoSenha"
              rotulo="Confirmar nova senha"
              autoComplete="new-password"
              minLength={12}
              value={confirmacaoSenha}
              onChange={(e) => setConfirmacaoSenha(e.target.value)}
            />
            {avisoErro}
            <button type="submit" className="btn-primary" disabled={enviando}>
              {enviando ? 'Salvando...' : 'Atualizar senha'}
            </button>
          </form>
        ) : codigosRecuperacao ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Guarde seus códigos de recuperação</h1>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Estes códigos aparecem uma única vez. Cada código permite recuperar o acesso se você perder o aplicativo
              autenticador.
            </p>
            <pre
              className="mono"
              style={{
                margin: 0,
                padding: '12px',
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.875rem',
              }}
            >
              {codigosRecuperacao.join('\n')}
            </pre>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void navigator.clipboard?.writeText(codigosRecuperacao.join('\n'))}
              >
                Copiar códigos
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  router.replace('/dashboard');
                  router.refresh();
                }}
              >
                Ir para o painel
              </button>
            </div>
          </div>
        ) : !usuario.mfaAtivo ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Configurar verificação em duas etapas</h1>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Contas de administrador exigem um autenticador TOTP (Google Authenticator, 1Password, Authy ou similar).
            </p>
            {!segredoMfa ? (
              <button type="button" className="btn-primary" disabled={enviando} onClick={() => void iniciarCadastroMfa()}>
                {enviando ? 'Gerando...' : 'Gerar chave do autenticador'}
              </button>
            ) : (
              <form onSubmit={confirmarCadastroMfa} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="field">
                  <label htmlFor="chaveMfa">Chave manual (Base32)</label>
                  <input id="chaveMfa" readOnly className="mono" value={segredoMfa.segredo} />
                </div>
                <div className="field">
                  <label htmlFor="codigoConfirmar">Código de 6 dígitos do aplicativo</label>
                  <input
                    id="codigoConfirmar"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    value={codigoTotp}
                    onChange={(e) => setCodigoTotp(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn-primary" disabled={enviando}>
                  {enviando ? 'Confirmando...' : 'Ativar verificação em duas etapas'}
                </button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={verificarMfa} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Verificação em duas etapas</h1>
            {!usarRecuperacao ? (
              <div className="field">
                <label htmlFor="codigoTotp">Código de 6 dígitos do autenticador</label>
                <input
                  id="codigoTotp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={codigoTotp}
                  onChange={(e) => setCodigoTotp(e.target.value)}
                />
              </div>
            ) : (
              <div className="field">
                <label htmlFor="codigoRec">Código de recuperação (uso único)</label>
                <input
                  id="codigoRec"
                  className="mono"
                  required
                  value={codigoRecuperacao}
                  onChange={(e) => setCodigoRecuperacao(e.target.value)}
                />
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="submit" className="btn-primary" disabled={enviando}>
                {enviando ? 'Verificando...' : 'Confirmar acesso'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setUsarRecuperacao((v) => !v);
                  setErro(null);
                }}
              >
                {usarRecuperacao ? 'Usar código do autenticador' : 'Usar código de recuperação'}
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
