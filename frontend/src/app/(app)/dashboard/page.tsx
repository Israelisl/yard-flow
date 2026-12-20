'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { EstadoErro, EstadoVazio, SkeletonCards, SkeletonTabela } from '@/components/Estados';
import { chamarProxyCliente } from '@/lib/erros-api';
import type { EstoqueSubcontratadas, ResumoDashboard } from '@/lib/tipos';
import { VOCABULARIO } from '@/lib/vocabulario';

export default function DashboardPage() {
  const [resumo, setResumo] = useState<ResumoDashboard | null>(null);
  const [estoque, setEstoque] = useState<EstoqueSubcontratadas | null>(null);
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
    ]).then(([rResumo, rEstoque]) => {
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
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Painel operacional</h1>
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
          <SkeletonCards quantidade={4} />
          <SkeletonTabela linhas={4} />
        </>
      ) : resumo ? (
        <>
          <section aria-label="Resumo por situação" className="grid-status" style={{ marginTop: 0 }}>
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
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>Divergência de NF</p>
            </article>
          </section>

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
        </>
      ) : null}
    </div>
  );
}
