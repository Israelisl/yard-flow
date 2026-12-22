'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { chamarProxyCliente } from '@/lib/erros-api';
import type { PerfilUsuario } from '@/lib/tipos';

export function CanalSuporteFeedback({ perfil }: { perfil: PerfilUsuario }) {
  const ehAdmin = perfil === 'ADMIN';
  const [aberto, setAberto] = useState(false);
  const [assunto, setAssunto] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [prioridade, setPrioridade] = useState<'BAIXA' | 'NORMAL' | 'URGENTE'>('NORMAL');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false);
    }
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aberto]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    setEnviando(true);
    const res = await chamarProxyCliente(ehAdmin ? '/suporte/chamados' : '/suporte/feedback', {
      metodo: 'POST',
      corpo: ehAdmin ? { assunto, mensagem, prioridade } : { assunto, mensagem },
    });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setAssunto('');
    setMensagem('');
    setPrioridade('NORMAL');
    setSucesso(ehAdmin ? 'Chamado registrado para o suporte técnico.' : 'Feedback enviado. Obrigado!');
  }

  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => {
          setErro(null);
          setSucesso(null);
          setAberto(true);
        }}
      >
        {ehAdmin ? 'Relatar um problema' : 'Enviar feedback'}
      </button>

      {aberto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ehAdmin ? 'Relatar um problema' : 'Enviar feedback'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAberto(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 60,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: '480px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{ehAdmin ? 'Relatar um problema' : 'Enviar feedback'}</h2>
              <button type="button" className="btn-secondary" onClick={() => setAberto(false)}>
                Fechar
              </button>
            </div>

            <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {ehAdmin && (
                <div className="field">
                  <label htmlFor="suporte-prioridade">Prioridade</label>
                  <select
                    id="suporte-prioridade"
                    value={prioridade}
                    onChange={(e) => setPrioridade(e.target.value as 'BAIXA' | 'NORMAL' | 'URGENTE')}
                  >
                    <option value="BAIXA">Baixa</option>
                    <option value="NORMAL">Normal</option>
                    <option value="URGENTE">Urgente</option>
                  </select>
                </div>
              )}

              <div className="field">
                <label htmlFor="suporte-assunto">Assunto</label>
                <input
                  id="suporte-assunto"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={assunto}
                  onChange={(e) => setAssunto(e.target.value)}
                  placeholder={ehAdmin ? 'Resumo do problema ou dúvida' : 'Resumo da sugestão'}
                />
              </div>

              <div className="field">
                <label htmlFor="suporte-mensagem">Mensagem ({mensagem.length}/2000)</label>
                <textarea
                  id="suporte-mensagem"
                  required
                  minLength={5}
                  maxLength={2000}
                  rows={4}
                  value={mensagem}
                  onChange={(e) => setMensagem(e.target.value)}
                  placeholder="Descreva os detalhes (sem incluir senhas ou dados pessoais desnecessários)."
                />
              </div>

              {erro && (
                <p role="alert" style={{ color: 'var(--danger)', margin: 0, fontSize: '0.875rem' }}>
                  {erro}
                </p>
              )}
              {sucesso && (
                <p role="status" style={{ color: 'var(--ok)', margin: 0, fontSize: '0.875rem' }}>
                  {sucesso}
                </p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn-secondary" onClick={() => setAberto(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={enviando}>
                  {enviando ? 'Enviando...' : 'Enviar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
