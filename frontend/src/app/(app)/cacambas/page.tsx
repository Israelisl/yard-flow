'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AlertaOperacao, EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { MenuAcoesLinha } from '@/components/MenuAcoesLinha';
import { chamarProxyCliente, formatarKgPtBr, rotuloPerfilUso, rotuloTipoRecipiente } from '@/lib/erros-api';
import type { Cacamba, ItemResumo, Usuario } from '@/lib/tipos';
import { VOCABULARIO } from '@/lib/vocabulario';

const ROTULO_STATUS: Record<Cacamba['statusCarga'], { texto: string; classe: string }> = {
  VAZIA: { texto: 'Vazia', classe: 'badge badge-ok' },
  EM_ENCHIMENTO: { texto: 'Em enchimento', classe: 'badge badge-info' },
  CHEIA_P_VENDA: { texto: 'Cheia p/ venda', classe: 'badge badge-warn' },
  COLETADA: { texto: 'Coletada', classe: 'badge' },
};

const STATUS_VALIDOS = new Set<string>(['VAZIA', 'EM_ENCHIMENTO', 'CHEIA_P_VENDA', 'COLETADA']);
const ONDE_VALIDOS = new Set<string>(['PATIO', 'UNIDADE_EXTERNA']);
const TIPOS_RECIPIENTE = ['ROLL_ON_RETA', 'ROLL_ON_ECOLOGICA', 'POLI_CONVENCIONAL', 'POLI_ECOLOGICA'] as const;
const PERFIS_USO = ['GIRO_SUBCONTRATADA', 'SOMENTE_FIXA'] as const;

function CacambasConteudo() {
  const searchParams = useSearchParams();
  const statusInicial = searchParams.get('statusCarga') ?? '';
  const ondeInicial = searchParams.get('onde') ?? '';
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [lista, setLista] = useState<Cacamba[]>([]);
  const [transportadoras, setTransportadoras] = useState<ItemResumo[]>([]);
  const [locais, setLocais] = useState<ItemResumo[]>([]);
  const [unidades, setUnidades] = useState<ItemResumo[]>([]);
  const [materiais, setMateriais] = useState<ItemResumo[]>([]);
  const [statusCarga, setStatusCarga] = useState(STATUS_VALIDOS.has(statusInicial) ? statusInicial : '');
  const [onde, setOnde] = useState(ONDE_VALIDOS.has(ondeInicial) ? ondeInicial : '');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [retorno, setRetorno] = useState<{ tipo: 'ok' | 'danger'; mensagem: string } | null>(null);
  const [versao, setVersao] = useState(0);

  // Modal de nova caçamba / edição cadastral
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [numero, setNumero] = useState('');
  const [tipoRecipiente, setTipoRecipiente] = useState<string>('ROLL_ON_RETA');
  const [perfilUso, setPerfilUso] = useState<string>('GIRO_SUBCONTRATADA');
  const [taraPadraoKg, setTaraPadraoKg] = useState('2400');
  const [proprietarioId, setProprietarioId] = useState('');
  const [ondeInicia, setOndeInicia] = useState<'local' | 'unidade'>('local');
  const [localId, setLocalId] = useState('');
  const [subcontratadaId, setSubcontratadaId] = useState('');
  const [materialPadraoId, setMaterialPadraoId] = useState('');

  // Modal de confirmação de exclusão
  const [alvoExclusao, setAlvoExclusao] = useState<Cacamba | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setBuscaAplicada(busca.trim()), 300);
    return () => clearTimeout(timer);
  }, [busca]);

  const recarregar = useCallback(() => {
    setCarregando(true);
    setErro(null);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    let ativo = true;
    const params = new URLSearchParams();
    if (statusCarga) params.set('statusCarga', statusCarga);
    if (onde) params.set('onde', onde);
    if (buscaAplicada) params.set('busca', buscaAplicada);
    const qs = params.toString() ? `?${params.toString()}` : '';

    void Promise.all([
      fetch('/api/sessao/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      chamarProxyCliente<Cacamba[]>(`/cacambas${qs}`),
    ]).then(([rMe, res]) => {
      if (!ativo) return;
      const u = (rMe?.usuario as Usuario | undefined) ?? null;
      if (u) setUsuario(u);
      if (!res.ok) {
        setErro(res.mensagem);
        setCarregando(false);
        return;
      }
      setLista(res.dados);
      setErro(null);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [statusCarga, onde, buscaAplicada, versao]);

  const ehAdmin = usuario?.perfil === 'ADMIN';

  useEffect(() => {
    if (!ehAdmin) return;
    let ativo = true;
    void Promise.all([
      chamarProxyCliente<ItemResumo[]>('/transportadoras?ativo=true'),
      chamarProxyCliente<ItemResumo[]>('/locais?ativo=true'),
      chamarProxyCliente<ItemResumo[]>('/subcontratadas?ativo=true'),
      chamarProxyCliente<ItemResumo[]>('/materiais?ativo=true'),
    ]).then(([rT, rL, rU, rM]) => {
      if (!ativo) return;
      if (rT.ok) setTransportadoras(rT.dados);
      if (rL.ok) setLocais(rL.dados);
      if (rU.ok) setUnidades(rU.dados);
      if (rM.ok) setMateriais(rM.dados);
    });
    return () => {
      ativo = false;
    };
  }, [ehAdmin]);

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

  function abrirNova() {
    setEditandoId(null);
    setErroModal(null);
    setNumero('');
    setTipoRecipiente('ROLL_ON_RETA');
    setPerfilUso('GIRO_SUBCONTRATADA');
    setTaraPadraoKg('2400');
    setProprietarioId(transportadoras[0] ? String(transportadoras[0].id) : '');
    setOndeInicia('local');
    setLocalId(locais[0] ? String(locais[0].id) : '');
    setSubcontratadaId(unidades[0] ? String(unidades[0].id) : '');
    setMaterialPadraoId('');
    setModalAberto(true);
  }

  function abrirEdicao(c: Cacamba) {
    setEditandoId(c.id);
    setErroModal(null);
    setNumero(c.numero);
    setTipoRecipiente(c.tipoRecipiente);
    setPerfilUso(c.perfilUso);
    setTaraPadraoKg(String(Number(c.taraPadraoKg)));
    setProprietarioId(String(c.proprietario.id));
    setMaterialPadraoId(c.materialPadrao ? String(c.materialPadrao.id) : '');
    setModalAberto(true);
  }

  async function salvarCacamba(e: React.FormEvent) {
    e.preventDefault();
    setErroModal(null);
    const tara = Number(taraPadraoKg.replace(',', '.'));
    if (!numero.trim() || Number.isNaN(tara) || tara <= 0) {
      setErroModal('Informe um número válido e uma tara maior que zero.');
      return;
    }
    if (!proprietarioId) {
      setErroModal('Selecione a transportadora proprietária.');
      return;
    }

    const corpoBase: Record<string, unknown> = {
      numero: numero.trim(),
      tipoRecipiente,
      perfilUso,
      taraPadraoKg: tara,
      proprietarioId: Number(proprietarioId),
    };

    let corpo: Record<string, unknown>;
    if (editandoId === null) {
      corpo = {
        ...corpoBase,
        ...(materialPadraoId ? { materialPadraoId: Number(materialPadraoId) } : {}),
        ...(ondeInicia === 'unidade'
          ? { subcontratadaId: subcontratadaId ? Number(subcontratadaId) : undefined }
          : { localId: localId ? Number(localId) : undefined }),
      };
    } else {
      corpo = {
        ...corpoBase,
        materialPadraoId: materialPadraoId ? Number(materialPadraoId) : null,
      };
    }

    setSalvando(true);
    const res = await chamarProxyCliente(editandoId === null ? '/cacambas' : `/cacambas/${editandoId}`, {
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
      mensagem: editandoId === null ? 'Caçamba cadastrada com sucesso.' : 'Caçamba atualizada com sucesso.',
    });
    recarregar();
  }

  async function confirmarExclusao() {
    if (!alvoExclusao) return;
    setExcluindo(true);
    setRetorno(null);
    const res = await chamarProxyCliente(`/cacambas/${alvoExclusao.id}`, { metodo: 'DELETE' });
    setExcluindo(false);
    const numRemovido = alvoExclusao.numero;
    setAlvoExclusao(null);
    if (!res.ok) {
      setRetorno({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setRetorno({ tipo: 'ok', mensagem: `Caçamba ${numRemovido} excluída com sucesso.` });
    recarregar();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div>
          <h1 className="page-title">Caçambas</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
            Situação, localização, material atual e bloqueios de todas as caçambas.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <a
            href={`/api/proxy/relatorios/cacambas.xlsx${statusCarga || buscaAplicada ? `?${new URLSearchParams({ ...(statusCarga ? { statusCarga } : {}), ...(buscaAplicada ? { busca: buscaAplicada } : {}) }).toString()}` : ''}`}
            className="btn-secondary"
          >
            Exportar Excel (.xlsx)
          </a>
          {ehAdmin ? (
            <button type="button" className="btn-primary" onClick={abrirNova}>
              + Nova caçamba
            </button>
          ) : null}
        </div>
      </div>

      <section className="card" aria-label="Filtros de caçambas">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="filtro-busca">Buscar por número</label>
            <input
              id="filtro-busca"
              type="search"
              placeholder="Ex.: R001"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filtro-status">Situação</label>
            <select id="filtro-status" value={statusCarga} onChange={(e) => setStatusCarga(e.target.value)}>
              <option value="">Todas</option>
              <option value="VAZIA">Vazia</option>
              <option value="EM_ENCHIMENTO">Em enchimento</option>
              <option value="CHEIA_P_VENDA">Cheia para venda</option>
              <option value="COLETADA">Coletada</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="filtro-onde">Localização</label>
            <select id="filtro-onde" value={onde} onChange={(e) => setOnde(e.target.value)}>
              <option value="">Todas</option>
              <option value="PATIO">No pátio interno</option>
              <option value="UNIDADE_EXTERNA">Em unidades externas</option>
            </select>
          </div>
        </div>
      </section>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} /> : null}
      {retorno ? <AlertaOperacao tipo={retorno.tipo} mensagem={retorno.mensagem} /> : null}

      {carregando ? (
        <SkeletonTabela linhas={6} />
      ) : lista.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma caçamba encontrada"
          descricao="Ajuste os filtros de busca ou situação para ver outros resultados."
          acao={
            statusCarga || onde || busca ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setStatusCarga('');
                  setOnde('');
                  setBusca('');
                }}
              >
                Limpar filtros
              </button>
            ) : ehAdmin ? (
              <button type="button" className="btn-primary" onClick={abrirNova}>
                + Nova caçamba
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Número</th>
                <th>Situação</th>
                <th>Onde está</th>
                <th>Material</th>
                <th>Tara padrão</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const selo = ROTULO_STATUS[c.statusCarga];
                return (
                  <tr key={c.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {c.numero}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <span className={selo.classe}>{selo.texto}</span>
                        {c.bloqueada ? <span className="badge badge-danger">Bloqueada</span> : null}
                      </div>
                    </td>
                    <td>
                      {c.subcontratada ? `${VOCABULARIO.unidadeExterna}: ${c.subcontratada.nome}` : (c.local?.nome ?? '-')}
                    </td>
                    <td>{c.materialAtual?.nome ?? '-'}</td>
                    <td className="mono">{formatarKgPtBr(c.taraPadraoKg)}</td>
                    <td>
                      {ehAdmin ? (
                        <MenuAcoesLinha
                          ariaLabel={`Ações da caçamba ${c.numero}`}
                          itens={[
                            { label: 'Histórico', href: `/movimentacoes?cacambaId=${c.id}` },
                            { label: 'Editar caçamba', onClick: () => abrirEdicao(c) },
                            { label: 'Excluir caçamba', perigo: true, onClick: () => setAlvoExclusao(c) },
                          ]}
                        />
                      ) : (
                        <Link href={`/movimentacoes?cacambaId=${c.id}`} className="btn-secondary">
                          Histórico
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalAberto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editandoId === null ? 'Nova caçamba' : 'Editar caçamba'}
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalAberto(false);
          }}
        >
          <div className="card modal-card">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                {editandoId === null ? 'Nova caçamba' : 'Editar caçamba'}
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
            <form onSubmit={salvarCacamba} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="cac-numero">Número</label>
                  <input
                    id="cac-numero"
                    type="text"
                    required
                    maxLength={50}
                    placeholder="Ex.: R020"
                    value={numero}
                    onChange={(e) => setNumero(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cac-tara">Tara padrão (kg)</label>
                  <input
                    id="cac-tara"
                    type="text"
                    inputMode="decimal"
                    required
                    value={taraPadraoKg}
                    onChange={(e) => setTaraPadraoKg(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cac-tipo">Tipo de recipiente</label>
                  <select id="cac-tipo" value={tipoRecipiente} onChange={(e) => setTipoRecipiente(e.target.value)}>
                    {TIPOS_RECIPIENTE.map((tipo) => (
                      <option key={tipo} value={tipo}>
                        {rotuloTipoRecipiente(tipo)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cac-perfil">Perfil de uso</label>
                  <select id="cac-perfil" value={perfilUso} onChange={(e) => setPerfilUso(e.target.value)}>
                    {PERFIS_USO.map((p) => (
                      <option key={p} value={p}>
                        {rotuloPerfilUso(p)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cac-prop">Proprietário (transportadora)</label>
                  <select
                    id="cac-prop"
                    required
                    value={proprietarioId}
                    onChange={(e) => setProprietarioId(e.target.value)}
                  >
                    <option value="">Selecione...</option>
                    {transportadoras.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cac-mat-padrao">Material padrão (opcional)</label>
                  <select
                    id="cac-mat-padrao"
                    value={materialPadraoId}
                    onChange={(e) => setMaterialPadraoId(e.target.value)}
                  >
                    <option value="">Nenhum</option>
                    {materiais.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editandoId === null ? (
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="cac-onde">Onde inicia</label>
                    <select
                      id="cac-onde"
                      value={ondeInicia}
                      onChange={(e) => setOndeInicia(e.target.value as 'local' | 'unidade')}
                    >
                      <option value="local">No pátio (local)</option>
                      <option value="unidade">Em {VOCABULARIO.unidadeExternaMin}</option>
                    </select>
                  </div>
                  {ondeInicia === 'local' ? (
                    <div className="field">
                      <label htmlFor="cac-local">Local inicial</label>
                      <select id="cac-local" value={localId} onChange={(e) => setLocalId(e.target.value)}>
                        <option value="">Padrão de vazias</option>
                        {locais.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="field">
                      <label htmlFor="cac-unidade">{VOCABULARIO.unidadeExterna} inicial</label>
                      <select
                        id="cac-unidade"
                        required
                        value={subcontratadaId}
                        onChange={(e) => setSubcontratadaId(e.target.value)}
                      >
                        <option value="">Selecione...</option>
                        {unidades.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Para alterar local, situação ou bloqueio de uma caçamba existente, registre uma movimentação ou use
                  Corrigir lançamento.
                </p>
              )}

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
          aria-label="Confirmar exclusão de caçamba"
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAlvoExclusao(null);
          }}
        >
          <div className="card modal-card" style={{ maxWidth: '440px' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Confirmar exclusão</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Deseja excluir a caçamba <strong>{alvoExclusao.numero}</strong>? Se houver movimentações ou programações
              vinculadas, o sistema impedirá a exclusão.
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

export default function CacambasPage() {
  return (
    <Suspense fallback={<SkeletonTabela linhas={6} />}>
      <CacambasConteudo />
    </Suspense>
  );
}
