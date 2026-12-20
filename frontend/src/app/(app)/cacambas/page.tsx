'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { chamarProxyCliente, formatarKgPtBr } from '@/lib/erros-api';
import type { Cacamba } from '@/lib/tipos';
import { VOCABULARIO } from '@/lib/vocabulario';

const ROTULO_STATUS: Record<Cacamba['statusCarga'], { texto: string; classe: string }> = {
  VAZIA: { texto: 'Vazia', classe: 'badge badge-ok' },
  EM_ENCHIMENTO: { texto: 'Em enchimento', classe: 'badge badge-info' },
  CHEIA_P_VENDA: { texto: 'Cheia p/ venda', classe: 'badge badge-warn' },
  COLETADA: { texto: 'Coletada', classe: 'badge' },
};

export default function CacambasPage() {
  const [lista, setLista] = useState<Cacamba[]>([]);
  const [statusCarga, setStatusCarga] = useState('');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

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
    if (buscaAplicada) params.set('busca', buscaAplicada);
    const qs = params.toString() ? `?${params.toString()}` : '';

    void chamarProxyCliente<Cacamba[]>(`/cacambas${qs}`).then((res) => {
      if (!ativo) return;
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
  }, [statusCarga, buscaAplicada, versao]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Caçambas</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
            Situação, localização, material atual e bloqueios de todas as caçambas.
          </p>
        </div>
        <a
          href={`/api/proxy/relatorios/cacambas.xlsx${statusCarga || buscaAplicada ? `?${new URLSearchParams({ ...(statusCarga ? { statusCarga } : {}), ...(buscaAplicada ? { busca: buscaAplicada } : {}) }).toString()}` : ''}`}
          className="btn-secondary"
        >
          Exportar Excel (.xlsx)
        </a>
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
        </div>
      </section>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} /> : null}

      {carregando ? (
        <SkeletonTabela linhas={6} />
      ) : lista.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma caçamba encontrada"
          descricao="Ajuste os filtros de busca ou situação para ver outros resultados."
          acao={
            statusCarga || busca ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setStatusCarga('');
                  setBusca('');
                }}
              >
                Limpar filtros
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
                      {c.subcontratada ? `${VOCABULARIO.unidadeExterna}: ${c.subcontratada.nome}` : (c.local?.nome ?? '—')}
                    </td>
                    <td>{c.materialAtual?.nome ?? '—'}</td>
                    <td className="mono">{formatarKgPtBr(c.taraPadraoKg)}</td>
                    <td>
                      <Link href={`/movimentacoes?cacambaId=${c.id}`} className="btn-secondary">
                        Histórico
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
