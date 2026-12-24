'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertaOperacao, EstadoErro, EstadoVazio, SkeletonPainelQuadro, SkeletonTabela } from '@/components/Estados';
import { Janela } from '@/components/Janela';
import { calcularIndicadoresPainel, montarCelulasSituacaoPainel } from '@/lib/dashboard-indicadores';
import { chamarProxyCliente, formatarDataPtBr, rotuloStatusCarga, rotuloTipoParceiro } from '@/lib/erros-api';
import {
  podeExecutar,
  type EstoqueSubcontratadas,
  type ResumoDashboard,
  type TipoParceiro,
  type UnidadeExternaCadastro,
  type Usuario,
} from '@/lib/tipos';
import { VOCABULARIO } from '@/lib/vocabulario';

const UNIDADES_VISIVEIS = 3;
const PARADAS_VISIVEIS = 5;
const TIPOS_PARCEIRO: TipoParceiro[] = ['UNIDADE_EXTERNA', 'SUBCONTRATADA', 'CLIENTE', 'OPERACAO_EXTERNA'];

const contar = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;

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
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [resumo, setResumo] = useState<ResumoDashboard | null>(null);
  const [estoque, setEstoque] = useState<EstoqueSubcontratadas | null>(null);
  const [paradas, setParadas] = useState<ParadasDashboard | null>(null);
  const [pendencias, setPendencias] = useState<PendenciasDashboard | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [retorno, setRetorno] = useState<{ tipo: 'ok' | 'danger'; mensagem: string } | null>(null);
  const [versao, setVersao] = useState(0);
  const [verTodasUnidades, setVerTodasUnidades] = useState(false);
  const [verTodasParadas, setVerTodasParadas] = useState(false);

  const [unidadeEditando, setUnidadeEditando] = useState<UnidadeExternaCadastro | null>(null);
  const [uniNome, setUniNome] = useState('');
  const [uniTipo, setUniTipo] = useState<TipoParceiro>('UNIDADE_EXTERNA');
  const [uniAtivo, setUniAtivo] = useState(true);
  const [salvandoUni, setSalvandoUni] = useState(false);
  const [erroUni, setErroUni] = useState<string | null>(null);

  const recarregar = useCallback(() => {
    setCarregando(true);
    setErro(null);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    let ativo = true;
    void Promise.all([
      fetch('/api/sessao/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      chamarProxyCliente<ResumoDashboard>('/dashboard/resumo'),
      chamarProxyCliente<EstoqueSubcontratadas>('/dashboard/subcontratadas'),
      chamarProxyCliente<ParadasDashboard>('/dashboard/paradas'),
      chamarProxyCliente<PendenciasDashboard>('/dashboard/pendencias-operacionais'),
    ]).then(([rMe, rResumo, rEstoque, rParadas, rPendencias]) => {
      if (!ativo) return;
      if (rMe?.usuario) setUsuario(rMe.usuario as Usuario);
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
      // o resto do painel continua útil, mas a parte que faltou não pode sumir calada
      const falhaParcial = [rParadas, rPendencias].find((r) => !r.ok);
      if (falhaParcial && !falhaParcial.ok) setErro(`Parte do painel não carregou. ${falhaParcial.mensagem}`);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [versao]);

  const ehAdmin = usuario?.perfil === 'ADMIN';
  const podeLancar = usuario ? podeExecutar(usuario.perfil, 'SAIDA_VAZIA') : false;
  const indicadores = resumo ? calcularIndicadoresPainel(resumo) : null;
  const celulasSituacao = indicadores ? montarCelulasSituacaoPainel(indicadores) : [];
  const segmentosBarra = celulasSituacao.filter((c) => c.valor > 0);
  const unidades = estoque?.subcontratadas ?? [];
  const unidadesVisiveis = verTodasUnidades ? unidades : unidades.slice(0, UNIDADES_VISIVEIS);
  const paradasVisiveis = verTodasParadas ? paradas?.itens : paradas?.itens.slice(0, PARADAS_VISIVEIS);
  const baseBarra = indicadores
    ? Math.max(
        indicadores.total,
        segmentosBarra.reduce((soma, s) => soma + s.valor, 0),
      )
    : 0;

  async function abrirEdicaoUnidade(id: number) {
    setRetorno(null);
    setErroUni(null);
    const res = await chamarProxyCliente<UnidadeExternaCadastro>(`/subcontratadas/${id}`);
    if (!res.ok) {
      setRetorno({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setUnidadeEditando(res.dados);
    setUniNome(res.dados.nome);
    setUniTipo(res.dados.tipoParceiro ?? 'UNIDADE_EXTERNA');
    setUniAtivo(res.dados.ativo);
  }

  async function salvarUnidade(e: React.FormEvent) {
    e.preventDefault();
    if (!unidadeEditando) return;
    setErroUni(null);
    setSalvandoUni(true);
    const res = await chamarProxyCliente<UnidadeExternaCadastro>(`/subcontratadas/${unidadeEditando.id}`, {
      metodo: 'PATCH',
      corpo: { nome: uniNome.trim(), tipoParceiro: uniTipo, ativo: uniAtivo },
    });
    setSalvandoUni(false);
    if (!res.ok) {
      setErroUni(res.mensagem);
      return;
    }
    setUnidadeEditando(null);
    setRetorno({ tipo: 'ok', mensagem: `${VOCABULARIO.unidadeExterna} atualizada com sucesso.` });
    recarregar();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        <div>
          <h1 className="page-title">Painel operacional</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
            Situação atual das caçambas no pátio e em {VOCABULARIO.unidadesExternasMin}.
          </p>
        </div>
        {podeLancar ? (
          <Link href="/movimentacoes" className="btn-primary">
            Nova movimentação
          </Link>
        ) : null}
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={recarregar} /> : null}
      {retorno ? <AlertaOperacao tipo={retorno.tipo} mensagem={retorno.mensagem} /> : null}

      {carregando ? (
        <>
          <SkeletonPainelQuadro />
          <SkeletonTabela linhas={4} />
        </>
      ) : resumo && indicadores ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <section aria-label="Resumo por situação" className="painel-quadro">
              <div className="painel-total-col">
                <span className="painel-kicker">Total da frota</span>
                <p className="mono painel-total-valor">{indicadores.total}</p>
                <p className="painel-sub">
                  {indicadores.coletadas > 0
                    ? `Caçambas cadastradas (${indicadores.coletadas} ${indicadores.coletadas === 1 ? 'coletada' : 'coletadas'})`
                    : 'Caçambas cadastradas'}
                </p>
                <div className="painel-barra-frota" aria-hidden="true">
                  {baseBarra > 0
                    ? segmentosBarra.map((seg) => (
                        <span
                          key={seg.chave}
                          style={{
                            width: `${(seg.valor / baseBarra) * 100}%`,
                            background: seg.cor,
                          }}
                        />
                      ))
                    : null}
                </div>
              </div>

              <div
                className={
                  indicadores.exibirPatioInternoFixas
                    ? 'painel-situacoes-grid painel-situacoes-grid--5'
                    : 'painel-situacoes-grid'
                }
              >
                {celulasSituacao.map((celula) => (
                  <Link key={celula.chave} href={celula.href} className="painel-celula">
                    <span className="painel-celula-topo">
                      <span className="painel-dot" style={{ background: celula.cor }} aria-hidden="true" />
                      <span className="painel-kicker">{celula.rotulo}</span>
                    </span>
                    <span
                      className="mono painel-valor"
                      style={celula.destaquePerigo ? { color: 'var(--danger)' } : undefined}
                    >
                      {celula.valor}
                    </span>
                    <span className="painel-sub">{celula.subtitulo}</span>
                  </Link>
                ))}
                {celulasSituacao.length === 5 ? <div className="painel-celula-vazia" aria-hidden="true" /> : null}
              </div>
            </section>

            {pendencias ? (
              <section aria-label="Pendências operacionais" className="painel-pendencias-faixa">
                <Link href="/programacoes" className="painel-pendencia-item">
                  <span>
                    <span className="painel-kicker">Programações</span>
                    <span className="painel-sub" style={{ display: 'block' }}>
                      Coletas agendadas
                    </span>
                  </span>
                  <span className="mono painel-pendencia-valor">{pendencias.coletasProgramadas?.total ?? 0}</span>
                </Link>
                <Link href="/movimentacoes?nfPendente=true" className="painel-pendencia-item">
                  <span>
                    <span className="painel-kicker">NF de venda</span>
                    <span className="painel-sub" style={{ display: 'block' }}>
                      Coletadas aguardando número de NF
                    </span>
                  </span>
                  <span className="mono painel-pendencia-valor">{pendencias.coletadasSemNfVenda?.total ?? 0}</span>
                </Link>
              </section>
            ) : null}
          </div>

          <section aria-labelledby="titulo-unidades-externas">
            <h2 id="titulo-unidades-externas" style={{ fontSize: '1.25rem', marginBottom: '12px' }}>
              Estoque em {VOCABULARIO.unidadesExternasMin}
            </h2>

            {!estoque || estoque.subcontratadas.length === 0 ? (
              <EstadoVazio
                titulo={`Nenhuma caçamba em ${VOCABULARIO.unidadeExternaMin}`}
                descricao="Todas as caçambas estão no pátio ou fora de operação no momento."
                acao={
                  podeLancar ? (
                    <Link href="/movimentacoes" className="btn-secondary">
                      Registrar saída vazia
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="table-wrap">
                  {unidadesVisiveis.map((sub) => (
                    <details key={sub.id} className="linha-abrivel">
                      <summary>
                        <span className="linha-abrivel-nome">{sub.nome}</span>
                        <span className="linha-abrivel-total">{contar(sub.total, 'caçamba', 'caçambas')}</span>
                      </summary>
                      <ul>
                        {sub.materiais.map((m) => (
                          <li key={m.material}>
                            <span>{m.material}</span>
                            <span className="mono">{m.quantidade}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="linha-abrivel-acoes">
                        <Link href={`/cacambas?subcontratadaId=${sub.id}`} className="btn-secondary">
                          Ver caçambas
                        </Link>
                        {ehAdmin ? (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => void abrirEdicaoUnidade(sub.id)}
                          >
                            Editar unidade
                          </button>
                        ) : null}
                      </div>
                    </details>
                  ))}
                </div>
                {unidades.length > UNIDADES_VISIVEIS ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ marginTop: '12px' }}
                    aria-expanded={verTodasUnidades}
                    onClick={() => setVerTodasUnidades((v) => !v)}
                  >
                    {verTodasUnidades ? 'Mostrar menos' : `Ver todas (${unidades.length})`}
                  </button>
                ) : null}
              </>
            )}
          </section>

          {paradas ? (
            <section aria-labelledby="titulo-paradas">
              <h2 id="titulo-paradas" style={{ fontSize: '1.25rem', marginBottom: '12px' }}>
                Caçambas paradas
              </h2>
              {paradas.itens.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  Nenhuma caçamba ultrapassou {paradas.dias} dias sem movimentação.
                </p>
              ) : (
                <div className="table-wrap">
                  <details className="linha-abrivel">
                    <summary>
                      <span className="linha-abrivel-nome">Há mais de {paradas.dias} dias</span>
                      <span className="linha-abrivel-total">{contar(paradas.total, 'caçamba', 'caçambas')}</span>
                    </summary>
                    <div style={{ overflowX: 'auto', borderTop: '1px solid var(--border)' }}>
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
                          {paradasVisiveis?.map((item) => (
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
                    {paradas.itens.length > PARADAS_VISIVEIS ? (
                      <div className="linha-abrivel-acoes">
                        <button
                          type="button"
                          className="btn-secondary"
                          aria-expanded={verTodasParadas}
                          onClick={() => setVerTodasParadas((v) => !v)}
                        >
                          {verTodasParadas ? 'Mostrar menos' : `Ver todas (${paradas.itens.length})`}
                        </button>
                      </div>
                    ) : null}
                    {verTodasParadas && paradas.total > paradas.itens.length ? (
                      <p style={{ margin: 0, padding: '0 16px 16px', color: 'var(--text-muted)' }}>
                        Mostrando as {paradas.itens.length} paradas há mais tempo, de {paradas.total}.
                      </p>
                    ) : null}
                  </details>
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}

      {unidadeEditando ? (
        <Janela
          rotulo={`Editar ${VOCABULARIO.unidadeExternaMin}`}
          larguraMaxima="460px"
          aoFechar={() => setUnidadeEditando(null)}
        >
          <div className="modal-header">
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Editar {VOCABULARIO.unidadeExternaMin}</h2>
            <button type="button" className="btn-secondary" onClick={() => setUnidadeEditando(null)}>
              Fechar
            </button>
          </div>
          {erroUni ? (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
              {erroUni}
            </div>
          ) : null}
          <form onSubmit={salvarUnidade} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="field">
              <label htmlFor="dash-uni-nome">Nome</label>
              <input
                id="dash-uni-nome"
                type="text"
                required
                maxLength={100}
                value={uniNome}
                onChange={(e) => setUniNome(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="dash-uni-tipo">Classificação</label>
              <select id="dash-uni-tipo" value={uniTipo} onChange={(e) => setUniTipo(e.target.value as TipoParceiro)}>
                {TIPOS_PARCEIRO.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {rotuloTipoParceiro(tipo)}
                  </option>
                ))}
              </select>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
              <input type="checkbox" checked={uniAtivo} onChange={(e) => setUniAtivo(e.target.checked)} />
              <span>Registro ativo</span>
            </label>
            <div className="modal-acoes">
              <button type="button" className="btn-secondary" onClick={() => setUnidadeEditando(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={salvandoUni}>
                {salvandoUni ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </Janela>
      ) : null}
    </div>
  );
}
