'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { EstadoErro, EstadoVazio, SkeletonCards, SkeletonTabela } from '@/components/Estados';
import { chamarProxyCliente, formatarDataPtBr, rotuloStatusCarga } from '@/lib/erros-api';
import type { EstoqueSubcontratadas, ResumoDashboard } from '@/lib/tipos';
import { VOCABULARIO } from '@/lib/vocabulario';

interface ParadasDashboard {
  dias: number;
  total: number;
  itens: Array<{
    numero: string;
    statusCarga: string;
    local: string | null;
    unidadeExterna: string | null;
    material: string | null;
    ultimaAtualizacao: string;
  }>;
}

interface PendenciasDashboard {
  coletasProgramadas: { total: number };
  coletadasSemNfVenda: { total: number };
  bloqueadasPorNf?: { total: number } | null;
}

export default function DashboardPage() {
  const [resumo, setResumo] = useState<ResumoDashboard | null>(null);
  const [estoque, setEstoque] = useState<EstoqueSubcontratadas | null>(null);
  const [paradas, setParadas] = useState<ParadasDashboard | null>(null);
  const [pendencias, setPendencias] = useState<PendenciasDashboard | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  const recarregar = useCallback(() => {
    setCarregando(true);
    setErro(null);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    let ativo = true;
    void Promise.all([
      chamarProxyCliente<ResumoDashboard>('/dashboard/resumo'),
      chamarProxyCliente<EstoqueSubcontratadas>('/dashboard/subcontratadas'),
      chamarProxyCliente<ParadasDashboard>('/dashboard/paradas'),
      chamarProxyCliente<PendenciasDashboard>('/dashboard/pendencias-operacionais'),
    ]).then(([rResumo, rEstoque, rParadas, rPendencias]) => {
      if (!ativo) return;
      if (!rResumo.ok) {
        setErro(rResumo.mensagem);
        setCarregando(false);
        return;
      }
      if (!rEstoque.ok) {
        setErro(rEstoque.mensagem);
        setCarregando(false);
        return;
      }
      setResumo(rResumo.dados);
      setEstoque(rEstoque.dados);
      if (rParadas.ok) setParadas(rParadas.dados);
      if (rPendencias.ok) setPendencias(rPendencias.dados);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [versao]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div>
          <h1 className="page-title">Painel operacional</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
            Situação atual das caçambas no pátio e em {VOCABULARIO.unidadesExternasMin}.
          </p>
        </div>
        <Link href="/movimentacoes" className="btn-primary">
          Nova movimentação
        </Link>
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} /> : null}

      {carregando ? (
        <>
          <SkeletonCards quantidade={5} />
          <SkeletonTabela linhas={4} />
        </>
      ) : resumo ? (
        <>
          <section aria-label="Resumo por situação" className="grid-status-5">
            <article className="card">
              <span className="badge badge-info">Total</span>
              <p className="mono" style={{ fontSize: '1.75rem', fontWeight: 700, margin: '10px 0 2px' }}>
                {resumo.total}
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>Caçambas cadastradas</p>
            </article>

            <article className="card">
              <span className="badge badge-ok">Vazias</span>
              <p className="mono" style={{ fontSize: '1.75rem', fontWeight: 700, margin: '10px 0 2px' }}>
                {resumo.porStatus.VAZIA ?? 0}
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>Disponíveis no pátio</p>
            </article>

            <article className="card">
              <span className="badge badge-info">Em unidades externas</span>
              <p className="mono" style={{ fontSize: '1.75rem', fontWeight: 700, margin: '10px 0 2px' }}>
                {resumo.porStatus.EM_ENCHIMENTO ?? 0}
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>Em giro / enchimento</p>
            </article>

            <article className="card">
              <span className="badge badge-warn">Cheias p/ venda</span>
              <p className="mono" style={{ fontSize: '1.75rem', fontWeight: 700, margin: '10px 0 2px' }}>
                {resumo.porStatus.CHEIA_P_VENDA ?? 0}
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>Aguardando coleta</p>
            </article>

            <article className="card">
              <span className="badge badge-danger">Bloqueadas</span>
              <p className="mono" style={{ fontSize: '1.75rem', fontWeight: 700, margin: '10px 0 2px' }}>
                {resumo.bloqueadas ?? 0}
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Divergência de NF (entre as cheias)
              </p>
            </article>
          </section>

          {pendencias ? (
            <section aria-labelledby="titulo-pendencias">
              <h2 id="titulo-pendencias" style={{ fontSize: '1.25rem', marginBottom: '12px' }}>
                Pendências operacionais
              </h2>
              <div className="grid-status-2">
                <article className="card">
                  <span className="badge badge-info">Programações</span>
                  <p className="mono" style={{ fontSize: '1.5rem', fontWeight: 700, margin: '8px 0 2px' }}>
                    {pendencias.coletasProgramadas?.total ?? 0}
                  </p>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>Coletas agendadas</p>
                </article>
                <article className="card">
                  <span className="badge badge-warn">NF de venda</span>
                  <p className="mono" style={{ fontSize: '1.5rem', fontWeight: 700, margin: '8px 0 2px' }}>
                    {pendencias.coletadasSemNfVenda?.total ?? 0}
                  </p>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                    Coletadas aguardando número de NF
                  </p>
                </article>
              </div>
            </section>
          ) : null}

          <section aria-labelledby="titulo-unidades-externas">
            <h2 id="titulo-unidades-externas" style={{ fontSize: '1.25rem', marginBottom: '12px' }}>
              Estoque em {VOCABULARIO.unidadesExternasMin}
            </h2>

            {!estoque || estoque.subcontratadas.length === 0 ? (
              <EstadoVazio
                titulo={`Nenhuma caçamba em ${VOCABULARIO.unidadeExternaMin}`}
                descricao="Todas as caçambas estão no pátio ou fora de operação no momento."
                acao={
                  <Link href="/movimentacoes" className="btn-secondary">
                    Registrar saída vazia
                  </Link>
                }
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{VOCABULARIO.unidadeExterna}</th>
                      <th>Total</th>
                      <th>Materiais e caçambas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estoque.subcontratadas.map((sub) => (
                      <tr key={sub.id}>
                        <td style={{ fontWeight: 600 }}>{sub.nome}</td>
                        <td className="mono">{sub.total}</td>
                        <td>
                          {sub.materiais.map((m) => (
                            <div key={m.material} style={{ marginBottom: '4px' }}>
                              <span>{m.material}: </span>
                              <span className="mono">{m.cacambas.join(', ')}</span>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {paradas ? (
            <section aria-labelledby="titulo-paradas">
              <h2 id="titulo-paradas" style={{ fontSize: '1.25rem', marginBottom: '12px' }}>
                Caçambas paradas há mais de {paradas.dias} dias ({paradas.total})
              </h2>
              {paradas.itens.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  Nenhuma caçamba ultrapassou {paradas.dias} dias sem movimentação.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Caçamba</th>
                        <th>Situação</th>
                        <th>Localização</th>
                        <th>Material</th>
                        <th>Última atualização</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paradas.itens.map((item) => (
                        <tr key={item.numero}>
                          <td className="mono" style={{ fontWeight: 600 }}>
                            {item.numero}
                          </td>
                          <td>{rotuloStatusCarga(item.statusCarga)}</td>
                          <td>{item.unidadeExterna ?? item.local ?? '-'}</td>
                          <td>{item.material ?? '-'}</td>
                          <td className="mono">{formatarDataPtBr(item.ultimaAtualizacao)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
