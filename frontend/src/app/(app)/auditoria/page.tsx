'use client';

import { useCallback, useEffect, useState } from 'react';
import { EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { ACOES_AUDITORIA, detalhesDaMudanca, rotuloAcao, rotuloAlvo } from '@/lib/auditoria';
import { chamarProxyCliente } from '@/lib/api-navegador';
import { formatarDataPtBr } from '@/lib/formatos';

interface RegistroAuditoria {
  id: number | string;
  criadoEm: string;
  autorTipo: 'USUARIO' | 'SISTEMA' | 'DONO';
  autor: { id: number; nome: string } | null;
  acao: string;
  alvoTipo: string;
  alvoId: string;
  estadoAnterior: Record<string, unknown> | null;
  estadoNovo: Record<string, unknown> | null;
  motivo: string | null;
}

const POR_PAGINA = 50;
const SEM_FILTRO = { acao: '', de: '', ate: '' };

function quemFez(r: RegistroAuditoria): string {
  if (r.autorTipo === 'DONO') return 'Suporte da plataforma';
  return r.autor?.nome ?? 'Sistema';
}

export default function AuditoriaPage() {
  const [dados, setDados] = useState<{ total: number; itens: RegistroAuditoria[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const [pagina, setPagina] = useState(0);
  const [versao, setVersao] = useState(0);

  const recarregar = useCallback(() => {
    setDados(null);
    setErro(null);
    setVersao((v) => v + 1);
  }, []);

  function filtrar(mudanca: Partial<typeof SEM_FILTRO>) {
    setFiltro((f) => ({ ...f, ...mudanca }));
    setPagina(0);
    recarregar();
  }

  function irPara(nova: number) {
    setPagina(nova);
    recarregar();
  }

  const periodoInvertido = Boolean(filtro.de && filtro.ate && filtro.de > filtro.ate);

  useEffect(() => {
    if (periodoInvertido) return;
    let ativo = true;
    const qs = new URLSearchParams({ limite: String(POR_PAGINA), deslocamento: String(pagina * POR_PAGINA) });
    for (const [chave, valor] of Object.entries(filtro)) if (valor) qs.set(chave, valor);
    void chamarProxyCliente<{ total: number; itens: RegistroAuditoria[] }>(`/auditoria?${qs}`).then((res) => {
      if (!ativo) return;
      if (res.ok) setDados(res.dados);
      else setErro(res.mensagem);
    });
    return () => {
      ativo = false;
    };
  }, [filtro, pagina, periodoInvertido, versao]);

  const ultimaPagina = dados ? Math.max(0, Math.ceil(dados.total / POR_PAGINA) - 1) : 0;
  const temFiltro = Boolean(filtro.acao || filtro.de || filtro.ate);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 className="page-title">Auditoria</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Quem fez o quê na empresa, do mais recente para o mais antigo. Os registros não podem ser alterados.
        </p>
      </div>

      <section className="card" aria-label="Filtros da auditoria">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="aud-acao">Ação</label>
            <select id="aud-acao" value={filtro.acao} onChange={(e) => filtrar({ acao: e.target.value })}>
              <option value="">Todas</option>
              {ACOES_AUDITORIA.map(([codigo, rotulo]) => (
                <option key={codigo} value={codigo}>
                  {rotulo}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="aud-de">De</label>
            <input id="aud-de" type="date" value={filtro.de} onChange={(e) => filtrar({ de: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="aud-ate">Até</label>
            <input id="aud-ate" type="date" value={filtro.ate} onChange={(e) => filtrar({ ate: e.target.value })} />
          </div>
        </div>
      </section>

      {periodoInvertido ? (
        <EstadoErro mensagem="A data inicial não pode ser posterior à data final." />
      ) : erro ? (
        <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} />
      ) : !dados ? (
        <SkeletonTabela linhas={8} />
      ) : dados.itens.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum registro encontrado"
          descricao={
            temFiltro ? 'Ajuste a ação ou o período para ver outros registros.' : 'As ações da empresa aparecerão aqui.'
          }
          acao={
            temFiltro ? (
              <button type="button" className="btn-secondary" onClick={() => filtrar(SEM_FILTRO)}>
                Limpar filtros
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data/hora</th>
                  <th>Quem</th>
                  <th>Ação</th>
                  <th>Registro</th>
                  <th>Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((r) => {
                  const detalhes = detalhesDaMudanca(r.estadoAnterior, r.estadoNovo);
                  return (
                    <tr key={r.id}>
                      <td className="mono">{formatarDataPtBr(r.criadoEm)}</td>
                      <td>{quemFez(r)}</td>
                      <td style={{ fontWeight: 600 }}>{rotuloAcao(r.acao)}</td>
                      <td>
                        {rotuloAlvo(r.alvoTipo)}
                        <div
                          className="mono"
                          style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}
                        >
                          {r.alvoId}
                        </div>
                      </td>
                      <td>
                        {r.motivo ? <div>Motivo: {r.motivo}</div> : null}
                        {detalhes.length > 0 ? (
                          <details>
                            <summary style={{ cursor: 'pointer' }}>Ver dados</summary>
                            <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '0.8125rem' }}>
                              {detalhes.map((d) => (
                                <li key={d.campo} style={{ overflowWrap: 'anywhere' }}>
                                  <span className="mono">{d.campo}</span>: {d.valor}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : r.motivo ? null : (
                          '-'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <nav
            aria-label="Páginas da auditoria"
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}
          >
            <button type="button" className="btn-secondary" disabled={pagina === 0} onClick={() => irPara(pagina - 1)}>
              Mais recentes
            </button>
            <span role="status">
              {pagina * POR_PAGINA + 1} a {pagina * POR_PAGINA + dados.itens.length} de {dados.total}
            </span>
            <button
              type="button"
              className="btn-secondary"
              disabled={pagina >= ultimaPagina}
              onClick={() => irPara(pagina + 1)}
            >
              Mais antigos
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
