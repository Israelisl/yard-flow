'use client';

import { useState } from 'react';
import { BotaoCopiar } from '@/components/BotaoCopiar';
import { chamarProxyCliente } from '@/lib/api-navegador';

/** Confirma a chave já gerada com um código do aplicativo e mostra os códigos de recuperação. */
export function CadastroAutenticador({
  segredo,
  titulo,
  nivelTitulo: Titulo,
  rotuloConfirmar,
  rotuloConcluir,
  aoConcluir,
}: {
  segredo: string;
  titulo: string;
  nivelTitulo: 'h1' | 'h2';
  rotuloConfirmar: string;
  rotuloConcluir: string;
  aoConcluir: () => void;
}) {
  const [codigo, setCodigo] = useState('');
  const [codigosRecuperacao, setCodigosRecuperacao] = useState<string[] | null>(null);
  const [guardados, setGuardados] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{ codigosRecuperacao: string[] }>('/auth/mfa/confirmar', {
      metodo: 'POST',
      corpo: { codigo: codigo.trim() },
    });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setCodigosRecuperacao(res.dados.codigosRecuperacao);
  }

  const estiloTitulo = { margin: 0, fontSize: Titulo === 'h1' ? '1.5rem' : '1.2rem' };
  const estiloTexto = { margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' };

  if (codigosRecuperacao) {
    return (
      <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <Titulo style={estiloTitulo}>Guarde seus códigos de recuperação</Titulo>
        <p style={estiloTexto}>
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
          <BotaoCopiar texto={codigosRecuperacao.join('\n')} rotulo="Copiar códigos" />
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
          <input
            id="codigosGuardados"
            type="checkbox"
            checked={guardados}
            onChange={(e) => setGuardados(e.target.checked)}
          />
          <span>Guardei os códigos em um lugar seguro</span>
        </label>
        <button type="button" className="btn-primary" disabled={!guardados} onClick={aoConcluir}>
          {rotuloConcluir}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={confirmar} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <Titulo style={estiloTitulo}>{titulo}</Titulo>
      <p style={estiloTexto}>
        Adicione a chave no aplicativo autenticador (Google Authenticator, 1Password, Authy ou similar) e digite o
        código que ele mostrar.
      </p>
      <div className="field">
        <label htmlFor="chaveMfa">Chave manual (Base32)</label>
        <input id="chaveMfa" readOnly className="mono" value={segredo} />
      </div>
      <div className="field">
        <label htmlFor="codigoConfirmar">Código de 6 dígitos do aplicativo</label>
        <input
          id="codigoConfirmar"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
        />
      </div>
      {erro ? (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
          {erro}
        </div>
      ) : null}
      <button type="submit" className="btn-primary" disabled={enviando}>
        {enviando ? 'Confirmando...' : rotuloConfirmar}
      </button>
    </form>
  );
}
