'use client';

import { useState } from 'react';
import { CampoSenha } from '@/components/CampoSenha';

export function FormularioTrocaSenha({
  rotuloAtual,
  aoTrocar,
}: {
  rotuloAtual: string;
  aoTrocar: () => void | Promise<void>;
}) {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmacaoSenha, setConfirmacaoSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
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
      }).catch(() => null);
      if (!res) {
        setErro('Sem conexão com o servidor. Verifique sua rede e tente novamente.');
        return;
      }
      const payload = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setErro(payload?.message ?? 'Não foi possível atualizar a senha.');
        return;
      }
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmacaoSenha('');
      await aoTrocar();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={trocarSenha} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <CampoSenha
        id="senhaAtual"
        rotulo={rotuloAtual}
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
      {erro ? (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
          {erro}
        </div>
      ) : null}
      <button type="submit" className="btn-primary" disabled={enviando}>
        {enviando ? 'Salvando...' : 'Atualizar senha'}
      </button>
    </form>
  );
}
