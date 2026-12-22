'use client';

import { useCallback, useEffect, useState } from 'react';
import { EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { chamarProxyCliente, formatarDataPtBr } from '@/lib/erros-api';
import type { PerfilUsuario } from '@/lib/tipos';

interface UsuarioLista {
  id: number;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  ativo: boolean;
  trocaSenhaObrigatoria?: boolean;
  mfaAtivo?: boolean;
  criadoEm?: string;
}

interface SenhaTemporariaEmitida {
  email: string;
  senhaTemporaria: string;
  expiraEm?: string;
}

export default function UsuariosPage() {
  const [lista, setLista] = useState<UsuarioLista[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [perfil, setPerfil] = useState<'CONTROLE' | 'LOGISTICA' | 'AUDITOR'>('LOGISTICA');
  const [enviando, setEnviando] = useState(false);
  const [confirmarResetId, setConfirmarResetId] = useState<number | null>(null);
  const [senhaEmitida, setSenhaEmitida] = useState<SenhaTemporariaEmitida | null>(null);

  const [pedirSenha, setPedirSenha] = useState(false);
  const [senhaAdmin, setSenhaAdmin] = useState('');
  const [codigoTotp, setCodigoTotp] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);

  /** Ação sensível fora da janela de 5 minutos: abre a confirmação de senha em vez de só mostrar o erro. */
  function mostrarFalha(res: { mensagem: string; codigo?: string }) {
    if (res.codigo === 'REAUTENTICACAO_OBRIGATORIA') setPedirSenha(true);
    else setErro(res.mensagem);
  }

  async function confirmarIdentidade(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const res = await chamarProxyCliente('/auth/reautenticar', {
      metodo: 'POST',
      corpo: { senha: senhaAdmin, ...(codigoTotp.trim() ? { codigoTotp: codigoTotp.trim() } : {}) },
    });
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setPedirSenha(false);
    setSenhaAdmin('');
    setCodigoTotp('');
    setAviso('Identidade confirmada. Repita a ação nos próximos 5 minutos.');
  }

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    const res = await chamarProxyCliente<UsuarioLista[] | { itens: UsuarioLista[] }>('/usuarios');
    if (!res.ok) {
      setErro(res.mensagem);
      setCarregando(false);
      return;
    }
    setLista(Array.isArray(res.dados) ? res.dados : (res.dados.itens ?? []));
    setCarregando(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  async function criarUsuario(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    setSenhaEmitida(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{
      usuario?: { email: string };
      email?: string;
      senhaTemporaria: string;
      senhaTemporariaExpiraEm?: string;
    }>('/usuarios', {
      metodo: 'POST',
      corpo: { nome: nome.trim(), email: email.trim(), perfil },
    });
    setEnviando(false);
    setConfirmarResetId(null);
    if (!res.ok) {
      mostrarFalha(res);
      return;
    }
    setSenhaEmitida({
      email: res.dados.usuario?.email ?? res.dados.email ?? email.trim(),
      senhaTemporaria: res.dados.senhaTemporaria,
      expiraEm: res.dados.senhaTemporariaExpiraEm,
    });
    setNome('');
    setEmail('');
    void carregar();
  }

  async function resetarSenha(u: UsuarioLista) {
    setErro(null);
    setAviso(null);
    setSenhaEmitida(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{ senhaTemporaria: string; senhaTemporariaExpiraEm?: string }>(
      `/usuarios/${u.id}/reset-senha`,
      { metodo: 'POST' },
    );
    setEnviando(false);
    setConfirmarResetId(null);
    if (!res.ok) {
      mostrarFalha(res);
      return;
    }
    setSenhaEmitida({
      email: u.email,
      senhaTemporaria: res.dados.senhaTemporaria,
      expiraEm: res.dados.senhaTemporariaExpiraEm,
    });
    void carregar();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">Usuários da empresa</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Cadastre operadores, controle ou auditores. A senha temporária (72h) aparece uma única vez na criação ou no
          reset.
        </p>
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={() => void carregar()} /> : null}

      {aviso ? (
        <div className="alert alert-ok" role="status">
          {aviso}
        </div>
      ) : null}

      {pedirSenha ? (
        <form
          onSubmit={confirmarIdentidade}
          className="card form-grid"
          aria-labelledby="titulo-confirmar"
          style={{ alignItems: 'end' }}
        >
          <h2 id="titulo-confirmar" style={{ margin: 0, fontSize: '1.2rem', gridColumn: '1 / -1' }}>
            Confirme sua senha para continuar
          </h2>
          <div className="field">
            <label htmlFor="uSenhaAdmin">Sua senha atual</label>
            <input
              id="uSenhaAdmin"
              type="password"
              autoComplete="current-password"
              autoFocus
              required
              value={senhaAdmin}
              onChange={(e) => setSenhaAdmin(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="uTotp">Código de 6 dígitos do autenticador</label>
            <input
              id="uTotp"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={codigoTotp}
              onChange={(e) => setCodigoTotp(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={enviando}>
            {enviando ? 'Confirmando...' : 'Confirmar'}
          </button>
        </form>
      ) : null}

      {senhaEmitida ? (
        <section className="alert alert-ok" role="status" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <strong>Senha temporária gerada para {senhaEmitida.email} (exibida uma única vez):</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <code className="mono" style={{ fontSize: '1rem', fontWeight: 700 }}>
              {senhaEmitida.senhaTemporaria}
            </code>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void navigator.clipboard?.writeText(senhaEmitida.senhaTemporaria)}
            >
              Copiar senha
            </button>
          </div>
          {senhaEmitida.expiraEm ? (
            <span className="mono" style={{ fontSize: '0.78rem' }}>
              Válida até: {formatarDataPtBr(senhaEmitida.expiraEm)}
            </span>
          ) : null}
        </section>
      ) : null}

      <section className="card" aria-labelledby="titulo-novo-usuario">
        <h2 id="titulo-novo-usuario" style={{ marginTop: 0, fontSize: '1.2rem' }}>
          Novo usuário
        </h2>
        <form onSubmit={criarUsuario} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="uNome">Nome</label>
            <input id="uNome" required minLength={2} maxLength={100} value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="uEmail">E-mail</label>
            <input
              id="uEmail"
              type="email"
              required
              maxLength={150}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="uPerfil">Perfil</label>
            <select
              id="uPerfil"
              value={perfil}
              onChange={(e) => setPerfil(e.target.value as 'CONTROLE' | 'LOGISTICA' | 'AUDITOR')}
            >
              <option value="LOGISTICA">LOGISTICA</option>
              <option value="CONTROLE">CONTROLE</option>
              <option value="AUDITOR">AUDITOR</option>
            </select>
          </div>
          <button type="submit" className="btn-primary" disabled={enviando}>
            {enviando ? 'Criando...' : 'Criar usuário'}
          </button>
        </form>
      </section>

      <section aria-labelledby="titulo-lista-usuarios">
        <h2 id="titulo-lista-usuarios" style={{ fontSize: '1.2rem', marginBottom: '12px' }}>
          Contas cadastradas
        </h2>
        {carregando ? (
          <SkeletonTabela linhas={4} />
        ) : lista.length === 0 ? (
          <EstadoVazio
            titulo="Nenhum usuário cadastrado"
            descricao="Use o formulário acima para criar a primeira conta operacional da empresa."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Perfil</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600 }}>{u.nome}</td>
                    <td className="mono">{u.email}</td>
                    <td>
                      <span className="badge badge-info mono">{u.perfil}</span>
                    </td>
                    <td>{u.ativo ? 'Ativo' : 'Inativo'}</td>
                    <td>
                      {u.perfil !== 'ADMIN' ? (
                        confirmarResetId === u.id ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                              Revoga sessões ativas e gera nova senha temporária.
                            </span>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn-danger"
                                disabled={enviando}
                                onClick={() => void resetarSenha(u)}
                              >
                                Confirmar reset
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={enviando}
                                onClick={() => setConfirmarResetId(null)}
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={enviando}
                            onClick={() => setConfirmarResetId(u.id)}
                          >
                            Resetar senha
                          </button>
                        )
                      ) : (
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Gerido por CLI do dono
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
