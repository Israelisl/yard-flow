'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertaOperacao, EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { chamarProxyCliente, formatarDataSomentePtBr, hojeEmSaoPaulo } from '@/lib/erros-api';
import type { Cacamba, ItemResumo, Usuario } from '@/lib/tipos';

interface ProgramacaoItem {
  id: number;
  dataPrevista: string;
  status: 'AGENDADA' | 'CONCLUIDA' | 'CANCELADA';
  observacao: string | null;
  cacamba: { id: number; numero: string; statusCarga: string };
  compradora: ItemResumo;
  material: ItemResumo | null;
  local: ItemResumo | null;
  criadoPor: ItemResumo;
}

export default function ProgramacoesPage() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [lista, setLista] = useState<ProgramacaoItem[]>([]);
  const [cacambasCheias, setCacambasCheias] = useState<Cacamba[]>([]);
  const [compradoras, setCompradoras] = useState<ItemResumo[]>([]);
  const [filtroStatus, setFiltroStatus] = useState('AGENDADA');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  const [cacambaId, setCacambaId] = useState('');
  const [compradoraId, setCompradoraId] = useState('');
  const [dataPrevista, setDataPrevista] = useState(() => hojeEmSaoPaulo());
  const [observacao, setObservacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [confirmarCancelamentoId, setConfirmarCancelamentoId] = useState<number | null>(null);
  const [retorno, setRetorno] = useState<{ tipo: 'ok' | 'danger'; mensagem: string } | null>(null);

  const recarregar = useCallback(() => {
    setCarregando(true);
    setErro(null);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    let ativo = true;
    const qs = filtroStatus ? `?status=${encodeURIComponent(filtroStatus)}` : '';
    void Promise.all([
      fetch('/api/sessao/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      chamarProxyCliente<ProgramacaoItem[]>(`/programacoes${qs}`),
      chamarProxyCliente<Cacamba[]>('/cacambas?statusCarga=CHEIA_P_VENDA'),
      chamarProxyCliente<ItemResumo[]>('/compradoras?ativo=true'),
    ]).then(([rMe, rProg, rCac, rComp]) => {
      if (!ativo) return;
      if (rMe?.usuario) setUsuario(rMe.usuario as Usuario);
      const falha = [rProg, rCac, rComp].find((r) => !r.ok);
      if (falha && !falha.ok) {
        setErro(falha.mensagem);
        setCarregando(false);
        return;
      }
      if (rProg.ok) setLista(rProg.dados);
      if (rCac.ok) setCacambasCheias(rCac.dados.filter((c) => !c.bloqueada));
      if (rComp.ok) setCompradoras(rComp.dados);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [filtroStatus, versao]);

  const podeAgendar = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'CONTROLE';

  async function agendar(e: React.FormEvent) {
    e.preventDefault();
    setRetorno(null);
    if (!cacambaId || !compradoraId || !dataPrevista) {
      setRetorno({ tipo: 'danger', mensagem: 'Preencha caçamba, compradora e data prevista.' });
      return;
    }
    setEnviando(true);
    const res = await chamarProxyCliente<ProgramacaoItem>('/programacoes', {
      metodo: 'POST',
      corpo: {
        cacambaId: Number(cacambaId),
        compradoraId: Number(compradoraId),
        dataPrevista,
        observacao: observacao.trim() || undefined,
      },
    });
    setEnviando(false);
    if (!res.ok) {
      setRetorno({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setCacambaId('');
    setObservacao('');
    setRetorno({ tipo: 'ok', mensagem: `Coleta agendada para a caçamba ${res.dados.cacamba.numero}.` });
    recarregar();
  }

  async function cancelar(id: number) {
    setEnviando(true);
    setRetorno(null);
    const res = await chamarProxyCliente<ProgramacaoItem>(`/programacoes/${id}/cancelar`, { metodo: 'PATCH' });
    setEnviando(false);
    setConfirmarCancelamentoId(null);
    if (!res.ok) {
      setRetorno({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setRetorno({ tipo: 'ok', mensagem: `Programação #${id} cancelada.` });
    recarregar();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">Programação diária de coletas</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Agendamento de caçambas cheias e desbloqueadas por compradora. Ao concluir a venda/coleta, o agendamento fecha
          automaticamente.
        </p>
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} /> : null}
      {retorno ? <AlertaOperacao tipo={retorno.tipo} mensagem={retorno.mensagem} /> : null}

      {podeAgendar ? (
        <section className="card" aria-label="Novo agendamento de coleta">
          <h2 style={{ marginTop: 0, fontSize: '1.25rem' }}>Agendar coleta</h2>
          <form onSubmit={agendar} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="prog-cacamba">Caçamba cheia disponível</label>
                <select id="prog-cacamba" required value={cacambaId} onChange={(e) => setCacambaId(e.target.value)}>
                  <option value="">Selecione...</option>
                  {cacambasCheias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.numero} · {c.materialAtual?.nome ?? 'Sem material'} ({c.local?.nome ?? 'Pátio'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="prog-compradora">Compradora</label>
                <select
                  id="prog-compradora"
                  required
                  value={compradoraId}
                  onChange={(e) => setCompradoraId(e.target.value)}
                >
                  <option value="">Selecione...</option>
                  {compradoras.map((comp) => (
                    <option key={comp.id} value={comp.id}>
                      {comp.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="prog-data">Data prevista</label>
                <input
                  id="prog-data"
                  type="date"
                  min={hojeEmSaoPaulo()}
                  required
                  value={dataPrevista}
                  onChange={(e) => setDataPrevista(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="prog-obs">Observação (opcional)</label>
                <input id="prog-obs" type="text" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
              </div>
            </div>

            <div>
              <button type="submit" className="btn-primary" disabled={enviando}>
                {enviando ? 'Agendando...' : 'Agendar coleta'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section aria-label="Lista de programações">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Coletas programadas</h2>
          <div className="field" style={{ minWidth: '180px' }}>
            <label htmlFor="prog-filtro-status">Status</label>
            <select id="prog-filtro-status" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
              <option value="">Todos</option>
              <option value="AGENDADA">Agendadas</option>
              <option value="CONCLUIDA">Concluídas</option>
              <option value="CANCELADA">Canceladas</option>
            </select>
          </div>
        </div>

        {carregando ? (
          <SkeletonTabela linhas={4} />
        ) : lista.length === 0 && erro ? null : lista.length === 0 ? (
          <EstadoVazio
            titulo="Nenhuma programação encontrada"
            descricao="Nenhuma coleta cadastrada para o filtro selecionado."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Caçamba</th>
                  <th>Compradora</th>
                  <th>Material / Local</th>
                  <th>Status</th>
                  {podeAgendar ? <th>Ação</th> : null}
                </tr>
              </thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">{formatarDataSomentePtBr(p.dataPrevista)}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {p.cacamba.numero}
                    </td>
                    <td>{p.compradora.nome}</td>
                    <td>
                      {p.material?.nome ?? '-'} · {p.local?.nome ?? '-'}
                    </td>
                    <td>
                      <span
                        className={
                          p.status === 'CONCLUIDA'
                            ? 'badge badge-ok'
                            : p.status === 'CANCELADA'
                              ? 'badge badge-danger'
                              : 'badge badge-warn'
                        }
                      >
                        {p.status === 'CONCLUIDA' ? 'Concluída' : p.status === 'CANCELADA' ? 'Cancelada' : 'Agendada'}
                      </span>
                    </td>
                    {podeAgendar ? (
                      <td>
                        {p.status === 'AGENDADA' ? (
                          confirmarCancelamentoId === p.id ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn-danger"
                                disabled={enviando}
                                onClick={() => void cancelar(p.id)}
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={enviando}
                                onClick={() => setConfirmarCancelamentoId(null)}
                              >
                                Voltar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={enviando}
                              onClick={() => setConfirmarCancelamentoId(p.id)}
                            >
                              Cancelar
                            </button>
                          )
                        ) : (
                          '-'
                        )}
                      </td>
                    ) : null}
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
