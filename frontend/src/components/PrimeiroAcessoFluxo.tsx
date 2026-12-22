'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CadastroAutenticador } from '@/components/CadastroAutenticador';
import { FormularioTrocaSenha } from '@/components/FormularioTrocaSenha';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';
import { chamarProxyCliente } from '@/lib/erros-api';
import type { Usuario } from '@/lib/tipos';

export function PrimeiroAcessoFluxo({ usuarioInicial }: { usuarioInicial: Usuario }) {
  const router = useRouter();
  const [usuario, setUsuario] = useState<Usuario>(usuarioInicial);
  const [segredoMfa, setSegredoMfa] = useState<string | null>(null);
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

  async function aoTrocarSenha() {
    const atualizado = await atualizarEstadoUsuario();
    if (atualizado && !atualizado.trocaSenhaObrigatoria && !atualizado.mfaPendente) {
      irParaPainel();
    } else {
      setAviso('Senha atualizada. Conclua a verificação de dois fatores abaixo.');
    }
  }

  function irParaPainel() {
    router.replace('/dashboard');
    router.refresh();
  }

  async function iniciarCadastroMfa() {
    setErro(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{ segredo: string }>('/auth/mfa/iniciar', { metodo: 'POST' });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setSegredoMfa(res.dados.segredo);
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
    irParaPainel();
  }

  async function sair() {
    await fetch('/api/sessao/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  }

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

        {erro ? (
          <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
            {erro}
          </div>
        ) : null}

        {aviso ? (
          <div className="alert alert-ok" role="status">
            {aviso}
          </div>
        ) : null}

        {usuario.trocaSenhaObrigatoria ? (
          <>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Definir nova senha</h1>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Sua conta está com senha temporária. Cadastre uma senha definitiva de pelo menos 12 caracteres para
              continuar.
            </p>
            <FormularioTrocaSenha rotuloAtual="Senha temporária atual" aoTrocar={aoTrocarSenha} />
          </>
        ) : !usuario.mfaAtivo ? (
          segredoMfa ? (
            <CadastroAutenticador
              segredo={segredoMfa}
              titulo="Configurar verificação em duas etapas"
              nivelTitulo="h1"
              rotuloConfirmar="Ativar verificação em duas etapas"
              rotuloConcluir="Ir para o painel"
              aoConcluir={irParaPainel}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Configurar verificação em duas etapas</h1>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                Contas de administrador exigem um autenticador TOTP (Google Authenticator, 1Password, Authy ou similar).
              </p>
              <button type="button" className="btn-primary" disabled={enviando} onClick={() => void iniciarCadastroMfa()}>
                {enviando ? 'Gerando...' : 'Gerar chave do autenticador'}
              </button>
            </div>
          )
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
