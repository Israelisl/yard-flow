'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertaOperacao, EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { MenuAcoesLinha } from '@/components/MenuAcoesLinha';
import { chamarProxyCliente, rotuloFuncaoLocal, rotuloTipoParceiro } from '@/lib/erros-api';
import type {
  CompradoraCadastro,
  FuncaoLocal,
  LocalCadastro,
  MaterialCadastro,
  TipoParceiro,
  TransportadoraCadastro,
  UnidadeExternaCadastro,
  Usuario,
} from '@/lib/tipos';

type AbaCadastro = 'unidades' | 'locais' | 'materiais' | 'compradoras' | 'transportadoras';

const ABAS: Array<{ id: AbaCadastro; label: string; novoLabel: string; rota: string }> = [
  { id: 'unidades', label: 'Unidades externas', novoLabel: '+ Nova unidade externa', rota: '/subcontratadas' },
  { id: 'locais', label: 'Locais', novoLabel: '+ Novo local', rota: '/locais' },
  { id: 'materiais', label: 'Materiais', novoLabel: '+ Novo material', rota: '/materiais' },
  { id: 'compradoras', label: 'Compradoras', novoLabel: '+ Nova compradora', rota: '/compradoras' },
  { id: 'transportadoras', label: 'Transportadoras', novoLabel: '+ Nova transportadora', rota: '/transportadoras' },
];

const FUNCOES_LOCAL: FuncaoLocal[] = ['VAZIAS_GIRO', 'FIXAS', 'CHEIAS_VENDA', 'MISTO', 'FORA_OPERACAO'];
const TIPOS_PARCEIRO: TipoParceiro[] = ['UNIDADE_EXTERNA', 'SUBCONTRATADA', 'CLIENTE', 'OPERACAO_EXTERNA'];

interface AlvoExclusao {
  id: number;
  nome: string;
  rota: string;
}

export default function CadastrosPage() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [aba, setAba] = useState<AbaCadastro>('unidades');
  const [unidades, setUnidades] = useState<UnidadeExternaCadastro[]>([]);
  const [locais, setLocais] = useState<LocalCadastro[]>([]);
  const [materiais, setMateriais] = useState<MaterialCadastro[]>([]);
  const [compradoras, setCompradoras] = useState<CompradoraCadastro[]>([]);
  const [transportadoras, setTransportadoras] = useState<TransportadoraCadastro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [retorno, setRetorno] = useState<{ tipo: 'ok' | 'danger'; mensagem: string } | null>(null);
  const [versao, setVersao] = useState(0);

  // Modal de criação/edição
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [tipoParceiro, setTipoParceiro] = useState<TipoParceiro>('UNIDADE_EXTERNA');
  const [funcaoLocal, setFuncaoLocal] = useState<FuncaoLocal>('VAZIAS_GIRO');
  const [transportadoraId, setTransportadoraId] = useState('');
  const [compradoraId, setCompradoraId] = useState('');
  const [permitePoli, setPermitePoli] = useState(true);
  const [materialNaColetaId, setMaterialNaColetaId] = useState('');

  // Modal de confirmação de exclusão
  const [alvoExclusao, setAlvoExclusao] = useState<AlvoExclusao | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const recarregar = useCallback(() => {
    setCarregando(true);
    setErro(null);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    let ativoReq = true;
    void Promise.all([
      fetch('/api/sessao/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      chamarProxyCliente<UnidadeExternaCadastro[]>('/subcontratadas'),
      chamarProxyCliente<LocalCadastro[]>('/locais'),
      chamarProxyCliente<MaterialCadastro[]>('/materiais'),
      chamarProxyCliente<CompradoraCadastro[]>('/compradoras'),
      chamarProxyCliente<TransportadoraCadastro[]>('/transportadoras'),
    ]).then(([rMe, rUni, rLoc, rMat, rComp, rTransp]) => {
      if (!ativoReq) return;
      if (rMe?.usuario) setUsuario(rMe.usuario as Usuario);
      const falha = [rUni, rLoc, rMat, rComp, rTransp].find((r) => !r.ok);
      if (falha && !falha.ok) {
        setErro(falha.mensagem);
        setCarregando(false);
        return;
      }
      if (rUni.ok) setUnidades(rUni.dados);
      if (rLoc.ok) setLocais(rLoc.dados);
      if (rMat.ok) setMateriais(rMat.dados);
      if (rComp.ok) setCompradoras(rComp.dados);
      if (rTransp.ok) setTransportadoras(rTransp.dados);
      setCarregando(false);
    });
    return () => {
      ativoReq = false;
    };
  }, [versao]);

  useEffect(() => {
    if (!modalAberto && !alvoExclusao) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setModalAberto(false);
        setAlvoExclusao(null);
      }
    }
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [modalAberto, alvoExclusao]);

  const abaAtual = ABAS.find((item) => item.id === aba) ?? ABAS[0];
  const ehAdmin = usuario?.perfil === 'ADMIN';

  function abrirCriacao() {
    setEditandoId(null);
    setErroModal(null);
    setNome('');
    setAtivo(true);
    setTipoParceiro('UNIDADE_EXTERNA');
    setFuncaoLocal('VAZIAS_GIRO');
    setTransportadoraId(transportadoras[0] ? String(transportadoras[0].id) : '');
    setCompradoraId(compradoras[0] ? String(compradoras[0].id) : '');
    setPermitePoli(true);
    setMaterialNaColetaId('');
    setModalAberto(true);
  }

  function abrirEdicaoUnidade(u: UnidadeExternaCadastro) {
    setAba('unidades');
    setEditandoId(u.id);
    setErroModal(null);
    setNome(u.nome);
    setTipoParceiro(u.tipoParceiro ?? 'UNIDADE_EXTERNA');
    setAtivo(u.ativo);
    setModalAberto(true);
  }

  function abrirEdicaoLocal(l: LocalCadastro) {
    setAba('locais');
    setEditandoId(l.id);
    setErroModal(null);
    setNome(l.nome);
    setFuncaoLocal(l.funcao);
    setAtivo(l.ativo);
    setModalAberto(true);
  }

  function abrirEdicaoMaterial(m: MaterialCadastro) {
    setAba('materiais');
    setEditandoId(m.id);
    setErroModal(null);
    setNome(m.nome);
    setCompradoraId(String(m.compradoraId));
    setPermitePoli(m.permitePoli);
    setMaterialNaColetaId(m.materialNaColetaId ? String(m.materialNaColetaId) : '');
    setAtivo(m.ativo);
    setModalAberto(true);
  }

  function abrirEdicaoCompradora(c: CompradoraCadastro) {
    setAba('compradoras');
    setEditandoId(c.id);
    setErroModal(null);
    setNome(c.nome);
    setTransportadoraId(String(c.transportadora.id));
    setAtivo(c.ativo);
    setModalAberto(true);
  }

  function abrirEdicaoTransportadora(t: TransportadoraCadastro) {
    setAba('transportadoras');
    setEditandoId(t.id);
    setErroModal(null);
    setNome(t.nome);
    setAtivo(t.ativo);
    setModalAberto(true);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErroModal(null);
    const nomeLimpo = nome.trim();
    if (!nomeLimpo) {
      setErroModal('Informe um nome válido.');
      return;
    }

    let corpo: Record<string, unknown> = { nome: nomeLimpo };
    if (aba === 'unidades') {
      corpo = { ...corpo, tipoParceiro, ...(editandoId !== null ? { ativo } : {}) };
    } else if (aba === 'locais') {
      corpo = { ...corpo, funcao: funcaoLocal, ...(editandoId !== null ? { ativo } : {}) };
    } else if (aba === 'materiais') {
      if (!compradoraId) {
        setErroModal('Selecione uma compradora.');
        return;
      }
      corpo = {
        ...corpo,
        compradoraId: Number(compradoraId),
        permitePoli,
        materialNaColetaId: materialNaColetaId ? Number(materialNaColetaId) : null,
        ...(editandoId !== null ? { ativo } : {}),
      };
    } else if (aba === 'compradoras') {
      if (!transportadoraId) {
        setErroModal('Selecione uma transportadora.');
        return;
      }
      corpo = {
        ...corpo,
        transportadoraId: Number(transportadoraId),
        ...(editandoId !== null ? { ativo } : {}),
      };
    } else if (editandoId !== null) {
      corpo = { ...corpo, ativo };
    }

    setSalvando(true);
    const res = await chamarProxyCliente(editandoId === null ? abaAtual.rota : `${abaAtual.rota}/${editandoId}`, {
      metodo: editandoId === null ? 'POST' : 'PATCH',
      corpo,
    });
    setSalvando(false);

    if (!res.ok) {
      setErroModal(res.mensagem);
      return;
    }

    setModalAberto(false);
    setRetorno({
      tipo: 'ok',
      mensagem: editandoId === null ? 'Cadastro criado com sucesso.' : 'Cadastro atualizado com sucesso.',
    });
    recarregar();
  }

  async function alternarAtivo(rota: string, id: number, novoAtivo: boolean) {
    setRetorno(null);
    const res = await chamarProxyCliente(`${rota}/${id}`, {
      metodo: 'PATCH',
      corpo: { ativo: novoAtivo },
    });
    if (!res.ok) {
      setRetorno({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setRetorno({
      tipo: 'ok',
      mensagem: novoAtivo ? 'Registro reativado com sucesso.' : 'Registro desativado com sucesso.',
    });
    recarregar();
  }

  async function confirmarExclusao() {
    if (!alvoExclusao) return;
    setExcluindo(true);
    setRetorno(null);
    const res = await chamarProxyCliente(`${alvoExclusao.rota}/${alvoExclusao.id}`, { metodo: 'DELETE' });
    setExcluindo(false);
    const nomeRemovido = alvoExclusao.nome;
    setAlvoExclusao(null);

    if (!res.ok) {
      setRetorno({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setRetorno({ tipo: 'ok', mensagem: `Registro "${nomeRemovido}" excluído com sucesso.` });
    recarregar();
  }

  if (usuario && !ehAdmin) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h1 className="page-title">Cadastros</h1>
        <section className="alert alert-danger" role="alert">
          Acesso restrito a administradores da empresa.
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div>
          <h1 className="page-title">Cadastros</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
            Gerencie unidades externas, locais do pátio, materiais, compradoras e transportadoras.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={abrirCriacao} disabled={carregando}>
          {abaAtual.novoLabel}
        </button>
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} /> : null}
      {retorno ? <AlertaOperacao tipo={retorno.tipo} mensagem={retorno.mensagem} /> : null}

      <div className="tabs" role="tablist" aria-label="Tipos de cadastro">
        {ABAS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={aba === item.id}
            className={aba === item.id ? 'btn-primary' : 'btn-secondary'}
            onClick={() => {
              setAba(item.id);
              setRetorno(null);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {carregando ? (
        <SkeletonTabela linhas={5} />
      ) : aba === 'unidades' ? (
        unidades.length === 0 ? (
          <EstadoVazio
            titulo="Nenhuma unidade externa cadastrada"
            descricao="Cadastre clientes, operações externas ou subcontratadas para liberar saídas."
            acao={
              <button type="button" className="btn-primary" onClick={abrirCriacao}>
                + Nova unidade externa
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Classificação</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {unidades.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600 }}>{u.nome}</td>
                    <td>{rotuloTipoParceiro(u.tipoParceiro)}</td>
                    <td>
                      <span className={u.ativo ? 'badge badge-ok' : 'badge badge-warn'}>
                        {u.ativo ? 'Ativa' : 'Inativa'}
                      </span>
                    </td>
                    <td>
                      <MenuAcoesLinha
                        ariaLabel={`Ações de ${u.nome}`}
                        itens={[
                          { label: 'Editar', onClick: () => abrirEdicaoUnidade(u) },
                          {
                            label: u.ativo ? 'Desativar' : 'Reativar',
                            onClick: () => void alternarAtivo('/subcontratadas', u.id, !u.ativo),
                          },
                          {
                            label: 'Excluir',
                            perigo: true,
                            onClick: () => setAlvoExclusao({ id: u.id, nome: u.nome, rota: '/subcontratadas' }),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : aba === 'locais' ? (
        locais.length === 0 ? (
          <EstadoVazio
            titulo="Nenhum local cadastrado"
            descricao="Cadastre baias e áreas do pátio para organizar as caçambas."
            acao={
              <button type="button" className="btn-primary" onClick={abrirCriacao}>
                + Novo local
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Função</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {locais.map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 600 }}>{l.nome}</td>
                    <td>{rotuloFuncaoLocal(l.funcao)}</td>
                    <td>
                      <span className={l.ativo ? 'badge badge-ok' : 'badge badge-warn'}>
                        {l.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td>
                      <MenuAcoesLinha
                        ariaLabel={`Ações de ${l.nome}`}
                        itens={[
                          { label: 'Editar', onClick: () => abrirEdicaoLocal(l) },
                          {
                            label: l.ativo ? 'Desativar' : 'Reativar',
                            onClick: () => void alternarAtivo('/locais', l.id, !l.ativo),
                          },
                          {
                            label: 'Excluir',
                            perigo: true,
                            onClick: () => setAlvoExclusao({ id: l.id, nome: l.nome, rota: '/locais' }),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : aba === 'materiais' ? (
        materiais.length === 0 ? (
          <EstadoVazio
            titulo="Nenhum material cadastrado"
            descricao="Cadastre os materiais aceitos e vincule cada um à compradora."
            acao={
              <button type="button" className="btn-primary" onClick={abrirCriacao}>
                + Novo material
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Compradora</th>
                  <th>Aceita poliguindaste</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {materiais.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontWeight: 600 }}>{m.nome}</td>
                    <td>{m.compradora}</td>
                    <td>{m.permitePoli ? 'Sim' : 'Não (só roll-on)'}</td>
                    <td>
                      <span className={m.ativo ? 'badge badge-ok' : 'badge badge-warn'}>
                        {m.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td>
                      <MenuAcoesLinha
                        ariaLabel={`Ações de ${m.nome}`}
                        itens={[
                          { label: 'Editar', onClick: () => abrirEdicaoMaterial(m) },
                          {
                            label: m.ativo ? 'Desativar' : 'Reativar',
                            onClick: () => void alternarAtivo('/materiais', m.id, !m.ativo),
                          },
                          {
                            label: 'Excluir',
                            perigo: true,
                            onClick: () => setAlvoExclusao({ id: m.id, nome: m.nome, rota: '/materiais' }),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : aba === 'compradoras' ? (
        compradoras.length === 0 ? (
          <EstadoVazio
            titulo="Nenhuma compradora cadastrada"
            descricao="Cadastre empresas compradoras vinculadas às transportadoras."
            acao={
              <button type="button" className="btn-primary" onClick={abrirCriacao}>
                + Nova compradora
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Transportadora</th>
                  <th>Materiais</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {compradoras.map((c) => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.nome}</td>
                    <td>{c.transportadora.nome}</td>
                    <td className="mono">{c.materiais.length}</td>
                    <td>
                      <span className={c.ativo ? 'badge badge-ok' : 'badge badge-warn'}>
                        {c.ativo ? 'Ativa' : 'Inativa'}
                      </span>
                    </td>
                    <td>
                      <MenuAcoesLinha
                        ariaLabel={`Ações de ${c.nome}`}
                        itens={[
                          { label: 'Editar', onClick: () => abrirEdicaoCompradora(c) },
                          {
                            label: c.ativo ? 'Desativar' : 'Reativar',
                            onClick: () => void alternarAtivo('/compradoras', c.id, !c.ativo),
                          },
                          {
                            label: 'Excluir',
                            perigo: true,
                            onClick: () => setAlvoExclusao({ id: c.id, nome: c.nome, rota: '/compradoras' }),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : transportadoras.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma transportadora cadastrada"
          descricao="Cadastre as transportadoras proprietárias das caçambas."
          acao={
            <button type="button" className="btn-primary" onClick={abrirCriacao}>
              + Nova transportadora
            </button>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {transportadoras.map((t) => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 600 }}>{t.nome}</td>
                  <td>
                    <span className={t.ativo ? 'badge badge-ok' : 'badge badge-warn'}>
                      {t.ativo ? 'Ativa' : 'Inativa'}
                    </span>
                  </td>
                  <td>
                    <MenuAcoesLinha
                      ariaLabel={`Ações de ${t.nome}`}
                      itens={[
                        { label: 'Editar', onClick: () => abrirEdicaoTransportadora(t) },
                        {
                          label: t.ativo ? 'Desativar' : 'Reativar',
                          onClick: () => void alternarAtivo('/transportadoras', t.id, !t.ativo),
                        },
                        {
                          label: 'Excluir',
                          perigo: true,
                          onClick: () => setAlvoExclusao({ id: t.id, nome: t.nome, rota: '/transportadoras' }),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalAberto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editandoId === null ? `Novo cadastro: ${abaAtual.label}` : `Editar: ${abaAtual.label}`}
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalAberto(false);
          }}
        >
          <div className="card modal-card">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                {editandoId === null ? `Novo registro (${abaAtual.label})` : `Editar (${abaAtual.label})`}
              </h2>
              <button type="button" className="btn-secondary" onClick={() => setModalAberto(false)}>
                Fechar
              </button>
            </div>

            {erroModal ? (
              <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
                {erroModal}
              </div>
            ) : null}

            <form onSubmit={salvar} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="field">
                <label htmlFor="cad-nome">Nome</label>
                <input
                  id="cad-nome"
                  type="text"
                  required
                  maxLength={100}
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                />
              </div>

              {aba === 'unidades' ? (
                <div className="field">
                  <label htmlFor="cad-tipo-parceiro">Classificação</label>
                  <select
                    id="cad-tipo-parceiro"
                    value={tipoParceiro}
                    onChange={(e) => setTipoParceiro(e.target.value as TipoParceiro)}
                  >
                    {TIPOS_PARCEIRO.map((tipo) => (
                      <option key={tipo} value={tipo}>
                        {rotuloTipoParceiro(tipo)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba === 'locais' ? (
                <div className="field">
                  <label htmlFor="cad-funcao-local">Função do local</label>
                  <select
                    id="cad-funcao-local"
                    value={funcaoLocal}
                    onChange={(e) => setFuncaoLocal(e.target.value as FuncaoLocal)}
                  >
                    {FUNCOES_LOCAL.map((funcao) => (
                      <option key={funcao} value={funcao}>
                        {rotuloFuncaoLocal(funcao)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba === 'compradoras' ? (
                <div className="field">
                  <label htmlFor="cad-transportadora">Transportadora</label>
                  <select
                    id="cad-transportadora"
                    required
                    value={transportadoraId}
                    onChange={(e) => setTransportadoraId(e.target.value)}
                  >
                    <option value="">Selecione...</option>
                    {transportadoras.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba === 'materiais' ? (
                <>
                  <div className="field">
                    <label htmlFor="cad-compradora">Compradora</label>
                    <select
                      id="cad-compradora"
                      required
                      value={compradoraId}
                      onChange={(e) => setCompradoraId(e.target.value)}
                    >
                      <option value="">Selecione...</option>
                      {compradoras.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="cad-mat-coleta">Material na coleta (opcional)</label>
                    <select
                      id="cad-mat-coleta"
                      value={materialNaColetaId}
                      onChange={(e) => setMaterialNaColetaId(e.target.value)}
                    >
                      <option value="">Mesmo material</option>
                      {materiais
                        .filter((m) => m.id !== editandoId)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nome}
                          </option>
                        ))}
                    </select>
                  </div>

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={permitePoli}
                      onChange={(e) => setPermitePoli(e.target.checked)}
                    />
                    <span>Permitir em caçambas poliguindaste</span>
                  </label>
                </>
              ) : null}

              {editandoId !== null ? (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                  <span>Registro ativo</span>
                </label>
              ) : null}

              <div className="modal-acoes">
                <button type="button" className="btn-secondary" onClick={() => setModalAberto(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={salvando}>
                  {salvando ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {alvoExclusao ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão"
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAlvoExclusao(null);
          }}
        >
          <div className="card modal-card" style={{ maxWidth: '440px' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Confirmar exclusão</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Deseja excluir <strong>{alvoExclusao.nome}</strong>? Se houver caçambas ou movimentações vinculadas, o
              sistema bloqueará a exclusão para preservar o histórico.
            </p>
            <div className="modal-acoes">
              <button type="button" className="btn-secondary" onClick={() => setAlvoExclusao(null)} disabled={excluindo}>
                Cancelar
              </button>
              <button type="button" className="btn-danger" onClick={() => void confirmarExclusao()} disabled={excluindo}>
                {excluindo ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
