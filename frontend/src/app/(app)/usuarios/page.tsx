'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CampoSenha } from '@/components/CampoSenha';
import { EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { BotaoCopiar } from '@/components/BotaoCopiar';
import { Janela } from '@/components/Janela';
import { MenuAcoesLinha } from '@/components/MenuAcoesLinha';
import { chamarProxyCliente, formatarDataPtBr } from '@/lib/erros-api';
import type { PerfilUsuario, RotulosPerfis, Usuario } from '@/lib/tipos';

interface UsuarioLista {
  id: number;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  ativo: boolean;
  trocaSenhaObrigatoria?: boolean;
  mfaAtivo?: boolean;
  resetSolicitadoEm?: string | null;
  criadoEm?: string;
}

interface SenhaTemporariaEmitida {
  email: string;
  senhaTemporaria: string;
  expiraEm?: string;
}

type PerfilEditavel = 'CONTROLE' | 'LOGISTICA' | 'AUDITOR';

type Acao =
  | { tipo: 'criar' }
  | { tipo: 'editar' | 'resetar-senha' | 'resetar-mfa' | 'desativar' | 'reativar' | 'excluir'; usuario: UsuarioLista };

const TEXTOS: Record<Acao['tipo'], { titulo: string; botao: string; explicacao: string; concluido: string }> = {
  criar: { titulo: 'Novo usuário', botao: 'Criar usuário', explicacao: '', concluido: 'Usuário criado.' },
  editar: {
    titulo: 'Editar usuário',
    botao: 'Salvar',
    explicacao: 'Trocar o e-mail ou o perfil desconecta a pessoa de todos os aparelhos.',
    concluido: 'Dados atualizados.',
  },
  'resetar-senha': {
    titulo: 'Resetar senha',
    botao: 'Resetar senha',
    explicacao: 'A pessoa é desconectada de todos os aparelhos e uma senha temporária é gerada para você entregar.',
    concluido: 'Senha resetada.',
  },
  'resetar-mfa': {
    titulo: 'Resetar autenticador',
    botao: 'Resetar autenticador',
    explicacao: 'O autenticador é removido, a pessoa é desconectada e passa a entrar só com a senha.',
    concluido: 'Autenticador removido.',
  },
  desativar: {
    titulo: 'Desativar usuário',
    botao: 'Desativar',
    explicacao: 'A pessoa é desconectada e não entra mais até ser reativada. A vaga na empresa é liberada.',
    concluido: 'Usuário desativado.',
  },
  reativar: {
    titulo: 'Reativar usuário',
    botao: 'Reativar',
    explicacao: 'A pessoa volta a entrar com a senha que já tinha e ocupa uma vaga na empresa.',
    concluido: 'Usuário reativado.',
  },
  excluir: {
    titulo: 'Excluir usuário',
    botao: 'Excluir',
    explicacao:
      'A pessoa perde o acesso e sai da lista, e isso não pode ser desfeito. O nome continua no histórico, e a vaga e o e-mail ficam livres.',
    concluido: 'Usuário excluído.',
  },
};

export default function UsuariosPage() {
  const [lista, setLista] = useState<UsuarioLista[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [perfil, setPerfil] = useState<PerfilEditavel>('LOGISTICA');
  const [enviando, setEnviando] = useState(false);
  const [senhaEmitida, setSenhaEmitida] = useState<SenhaTemporariaEmitida | null>(null);

  const [rotulos, setRotulos] = useState<RotulosPerfis>({});
  const [meuId, setMeuId] = useState<number | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [acao, setAcao] = useState<Acao | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [edicao, setEdicao] = useState<{ nome: string; email: string; perfil: PerfilEditavel } | null>(null);
  const [pedirSenha, setPedirSenha] = useState(false);
  const [senhaAdmin, setSenhaAdmin] = useState('');
  const [codigoTotp, setCodigoTotp] = useState('');

  // o código continua à vista: rótulo é livre e pode até repetir o nome de outro perfil
  const nomePerfil = (codigo: string) => {
    const rotulo = rotulos[codigo as PerfilUsuario];
    return rotulo ? `${rotulo} (${codigo})` : codigo;
  };

  function fecharAcao() {
    setAcao(null);
    setErroAcao(null);
    setPedirSenha(false);
    setSenhaAdmin('');
    setCodigoTotp('');
  }

  useEffect(() => {
    // sem o id, a própria linha só fica sem o atalho para Meu perfil
    void fetch('/api/sessao/me', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ usuario: Usuario }>) : null))
      .then((d) => setMeuId(d?.usuario.id ?? null))
      .catch(() => undefined);
    void chamarProxyCliente<{ rotulosPerfis?: RotulosPerfis }>('/configuracoes').then((res) => {
      if (res.ok) setRotulos(res.dados.rotulosPerfis ?? {});
    });
  }, []);

  function abrirAcao(tipo: Exclude<Acao['tipo'], 'criar'>, usuario: UsuarioLista) {
    fecharAcao();
    setErro(null);
    setAviso(null);
    if (tipo === 'editar') {
      setEdicao({ nome: usuario.nome, email: usuario.email, perfil: usuario.perfil as PerfilEditavel });
    }
    setAcao({ tipo, usuario });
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

  function pedido(a: Acao): { caminho: string; metodo: 'POST' | 'PATCH' | 'DELETE'; corpo?: unknown } {
    if (a.tipo === 'criar') {
      return { caminho: '/usuarios', metodo: 'POST', corpo: { nome: nome.trim(), email: email.trim(), perfil } };
    }
    const caminho = `/usuarios/${a.usuario.id}`;
    switch (a.tipo) {
      case 'editar':
        return { caminho, metodo: 'PATCH', corpo: edicao };
      case 'desativar':
      case 'reativar':
        return { caminho, metodo: 'PATCH', corpo: { ativo: a.tipo === 'reativar' } };
      case 'resetar-senha':
        return { caminho: `${caminho}/reset-senha`, metodo: 'POST' };
      case 'resetar-mfa':
        return { caminho: `${caminho}/reset-mfa`, metodo: 'POST' };
      case 'excluir':
        return { caminho, metodo: 'DELETE' };
    }
  }

  async function executar(a: Acao) {
    const { caminho, ...opcoes } = pedido(a);
    setErroAcao(null);
    setSenhaEmitida(null);
    setEnviando(true);
    const res = await chamarProxyCliente<{ senhaTemporaria?: string; senhaTemporariaExpiraEm?: string }>(
      caminho,
      opcoes,
    );
    setEnviando(false);
    if (!res.ok) {
      if (res.codigo === 'REAUTENTICACAO_OBRIGATORIA') {
        setAcao(a);
        setPedirSenha(true);
      } else if (a.tipo === 'criar') {
        // o formulário de criação fica na página, atrás da janela
        fecharAcao();
        setErro(res.mensagem);
      } else {
        setErroAcao(res.mensagem);
      }
      return;
    }
    fecharAcao();
    if (res.dados.senhaTemporaria) {
      setSenhaEmitida({
        email: a.tipo === 'criar' ? email.trim() : a.usuario.email,
        senhaTemporaria: res.dados.senhaTemporaria,
        expiraEm: res.dados.senhaTemporariaExpiraEm,
      });
    } else {
      setAviso(TEXTOS[a.tipo].concluido);
    }
    if (a.tipo === 'criar') {
      setNome('');
      setEmail('');
    }
    void carregar();
  }

  function criarUsuario(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    void executar({ tipo: 'criar' });
  }

  async function confirmarAcao(e: React.FormEvent) {
    e.preventDefault();
    if (!acao) return;
    if (pedirSenha) {
      setErroAcao(null);
      setEnviando(true);
      const res = await chamarProxyCliente('/auth/reautenticar', {
        metodo: 'POST',
        corpo: { senha: senhaAdmin, ...(codigoTotp.trim() ? { codigoTotp: codigoTotp.trim() } : {}) },
      });
      setEnviando(false);
      if (!res.ok) {
        setErroAcao(res.mensagem);
        return;
      }
      setPedirSenha(false);
      setSenhaAdmin('');
      setCodigoTotp('');
    }
    await executar(acao);
  }

  const pedidosDeSenha = lista.filter((u) => u.resetSolicitadoEm);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">Usuários da empresa</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Cadastre operadores, controle ou auditores. A senha temporária (72h) aparece uma única vez na criação ou no
          reset.
        </p>
      </div>

      {erro ? (
        <EstadoErro mensagem={erro} aoTentarNovamente={lista.length === 0 ? () => void carregar() : undefined} />
      ) : null}

      {aviso ? (
        <div className="alert alert-ok" role="status">
          {aviso}
        </div>
      ) : null}

      {pedidosDeSenha.length > 0 ? (
        <section className="alert" role="status">
          <strong>
            {pedidosDeSenha.length === 1 ? '1 pessoa pediu' : `${pedidosDeSenha.length} pessoas pediram`} uma senha
            nova:
          </strong>{' '}
          {pedidosDeSenha.map((u) => u.nome).join(', ')}. O pedido vem da tela de login, sem identificação. Confirme com
          a pessoa antes de usar Resetar senha no menu dela.
        </section>
      ) : null}

      {senhaEmitida ? (
        <section
          className="alert alert-ok"
          role="status"
          style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
        >
          <strong>Senha temporária gerada para {senhaEmitida.email} (exibida uma única vez):</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <code className="mono" style={{ fontSize: '1rem', fontWeight: 700 }}>
              {senhaEmitida.senhaTemporaria}
            </code>
            <BotaoCopiar
              key={senhaEmitida.senhaTemporaria}
              texto={senhaEmitida.senhaTemporaria}
              rotulo="Copiar senha"
              autoFocus
            />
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
            <input
              id="uNome"
              required
              minLength={2}
              maxLength={100}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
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
            <select id="uPerfil" value={perfil} onChange={(e) => setPerfil(e.target.value as PerfilEditavel)}>
              <option value="LOGISTICA">{nomePerfil('LOGISTICA')}</option>
              <option value="CONTROLE">{nomePerfil('CONTROLE')}</option>
              <option value="AUDITOR">{nomePerfil('AUDITOR')}</option>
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
        ) : lista.length === 0 && erro ? null : lista.length === 0 ? (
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
                      <span className="badge badge-info mono">{nomePerfil(u.perfil)}</span>
                    </td>
                    <td>
                      <span className={u.ativo ? 'badge badge-ok' : 'badge badge-warn'}>
                        {u.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                      {u.resetSolicitadoEm ? (
                        <div style={{ marginTop: '6px', fontSize: '0.8125rem' }}>
                          Pediu senha nova em {formatarDataPtBr(u.resetSolicitadoEm)}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {u.perfil !== 'ADMIN' ? (
                        <MenuAcoesLinha
                          ariaLabel={`Ações de ${u.nome}`}
                          itens={[
                            { label: 'Editar', onClick: () => abrirAcao('editar', u) },
                            { label: 'Resetar senha', onClick: () => abrirAcao('resetar-senha', u) },
                            {
                              label: 'Resetar autenticador',
                              desabilitado: !u.mfaAtivo,
                              onClick: () => abrirAcao('resetar-mfa', u),
                            },
                            {
                              label: u.ativo ? 'Desativar' : 'Reativar',
                              onClick: () => abrirAcao(u.ativo ? 'desativar' : 'reativar', u),
                            },
                            { label: 'Excluir', perigo: true, onClick: () => abrirAcao('excluir', u) },
                          ]}
                        />
                      ) : u.id === meuId ? (
                        <Link href="/perfil">Meu perfil</Link>
                      ) : (
                        <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                          Um administrador não altera outro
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

      {acao ? (
        <Janela
          rotulo={TEXTOS[acao.tipo].titulo}
          fecharAoClicarFora={!pedirSenha && acao.tipo !== 'editar'}
          larguraMaxima="440px"
          aoFechar={() => {
            if (!enviando) fecharAcao();
          }}
        >
          <form onSubmit={confirmarAcao} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>
              {TEXTOS[acao.tipo].titulo}
              {acao.tipo === 'criar' ? null : `: ${acao.usuario.nome}`}
            </h2>
            {pedirSenha ? (
              <>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>Confirme sua senha para continuar.</p>
                <CampoSenha
                  id="uSenhaAdmin"
                  rotulo="Sua senha"
                  autoComplete="current-password"
                  autoFocus
                  maxLength={72}
                  value={senhaAdmin}
                  onChange={(e) => setSenhaAdmin(e.target.value)}
                />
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
              </>
            ) : (
              <>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>{TEXTOS[acao.tipo].explicacao}</p>
                {acao.tipo === 'editar' && edicao ? (
                  <>
                    <div className="field">
                      <label htmlFor="eNome">Nome</label>
                      <input
                        id="eNome"
                        required
                        minLength={2}
                        maxLength={100}
                        value={edicao.nome}
                        onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="eEmail">E-mail</label>
                      <input
                        id="eEmail"
                        type="email"
                        required
                        maxLength={150}
                        value={edicao.email}
                        onChange={(e) => setEdicao({ ...edicao, email: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="ePerfil">Perfil</label>
                      <select
                        id="ePerfil"
                        value={edicao.perfil}
                        onChange={(e) => setEdicao({ ...edicao, perfil: e.target.value as PerfilEditavel })}
                      >
                        <option value="LOGISTICA">{nomePerfil('LOGISTICA')}</option>
                        <option value="CONTROLE">{nomePerfil('CONTROLE')}</option>
                        <option value="AUDITOR">{nomePerfil('AUDITOR')}</option>
                      </select>
                    </div>
                  </>
                ) : null}
              </>
            )}
            {erroAcao ? (
              <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
                {erroAcao}
              </div>
            ) : null}
            <div className="modal-acoes">
              <button type="button" className="btn-secondary" disabled={enviando} onClick={fecharAcao}>
                Cancelar
              </button>
              <button
                type="submit"
                className={acao.tipo === 'excluir' || acao.tipo === 'desativar' ? 'btn-danger' : 'btn-primary'}
                disabled={enviando}
              >
                {enviando ? 'Aguarde...' : TEXTOS[acao.tipo].botao}
              </button>
            </div>
          </form>
        </Janela>
      ) : null}
    </div>
  );
}
