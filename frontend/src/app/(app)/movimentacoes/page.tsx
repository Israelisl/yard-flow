'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BotaoExportar } from '@/components/BotaoExportar';
import { AlertaOperacao, EstadoErro, EstadoVazio, SkeletonTabela } from '@/components/Estados';
import { MenuAcoesLinha, type ItemMenuAcao } from '@/components/MenuAcoesLinha';
import {
  chamarProxyCliente,
  formatarDataPtBr,
  formatarKgPtBr,
  hojeEmSaoPaulo,
  lerNumeroPtBr,
  rotuloStatusCarga,
  rotuloTipoOperacao,
} from '@/lib/erros-api';
import {
  cacambaServeParaAba,
  dataHoraDoCampo,
  prepararFormularioParaCorrecao,
  type AbaMovimentacao,
} from '@/lib/movimentacoes-correcao';
import { VOCABULARIO } from '@/lib/vocabulario';
import {
  podeExecutar,
  podeExportar,
  type AcaoOperacional,
  type AvisoApi,
  type Cacamba,
  type ItemResumo,
  type LocalCadastro,
  type Movimentacao,
  type Usuario,
} from '@/lib/tipos';

type AbaOperacao = AbaMovimentacao;

const TAMANHO_PAGINA = 50;

const ABAS: Array<{ id: AbaOperacao; label: string; acao: AcaoOperacional }> = [
  { id: 'SAIDA_VAZIA', label: 'Saída vazia', acao: 'SAIDA_VAZIA' },
  { id: 'RETORNO_CHEIA', label: 'Retorno cheia', acao: 'RETORNO_CHEIA' },
  { id: 'CORRECAO_NF', label: 'Correção de NF', acao: 'CORRECAO_NF' },
  { id: 'VENDA_COLETA', label: 'Venda / coleta', acao: 'VENDA_COLETA' },
  { id: 'RETORNO_COMPRADORA', label: 'Retorno compradora', acao: 'RETORNO_COMPRADORA' },
  { id: 'MOVIMENTACAO_INTERNA', label: 'Movimentação interna', acao: 'MOVIMENTACAO_INTERNA' },
];

function MovimentacoesConteudo() {
  const params = useSearchParams();
  const filtroCacambaId = params.get('cacambaId') ?? '';
  const soNfPendente = params.get('nfPendente') === 'true';
  const caminhoHistorico = `/movimentacoes?${new URLSearchParams({
    limite: String(TAMANHO_PAGINA),
    ...(filtroCacambaId ? { cacambaId: filtroCacambaId } : {}),
    ...(soNfPendente ? { nfPendente: 'true' } : {}),
  })}`;

  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [aba, setAba] = useState<AbaOperacao>('SAIDA_VAZIA');
  const [cacambas, setCacambas] = useState<Cacamba[]>([]);
  const [locais, setLocais] = useState<LocalCadastro[]>([]);
  const [materiais, setMateriais] = useState<ItemResumo[]>([]);
  const [subcontratadas, setSubcontratadas] = useState<ItemResumo[]>([]);
  const [historico, setHistorico] = useState<Movimentacao[]>([]);
  const [temMais, setTemMais] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroMais, setErroMais] = useState<string | null>(null);
  const [fixasSubstituiveis, setFixasSubstituiveis] = useState<Cacamba[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);

  // Campos de formulário preservados em caso de erro
  const [cacambaId, setCacambaId] = useState('');
  const [subcontratadaId, setSubcontratadaId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [localDestinoId, setLocalDestinoId] = useState('');
  const [cacambaSubstituidaId, setCacambaSubstituidaId] = useState('');
  const [pesoBrutoKg, setPesoBrutoKg] = useState('');
  const [numeroNf, setNumeroNf] = useState('');
  const [pesoNfKg, setPesoNfKg] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [motorista, setMotorista] = useState('');
  const [observacao, setObservacao] = useState('');
  const [dataHora, setDataHora] = useState('');
  const [dataHoraOriginal, setDataHoraOriginal] = useState<string | null>(null);
  // só existe ao corrigir: é a tara da pesagem original, que pode diferir da cadastrada
  const [taraKg, setTaraKg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [retornoOp, setRetornoOp] = useState<{ tipo: 'ok' | 'danger'; mensagem: string; avisos?: AvisoApi[] } | null>(
    null,
  );

  // Ações inline no histórico (preencher ou corrigir NF da venda / corrigir ou desfazer lançamento)
  const formRef = useRef<HTMLElement>(null);
  const [nfAlvoId, setNfAlvoId] = useState<string | null>(null);
  const [nfValor, setNfValor] = useState('');
  const [nfJustificativa, setNfJustificativa] = useState('');
  const [estornoAlvoId, setEstornoAlvoId] = useState<string | null>(null);
  const [estornoModo, setEstornoModo] = useState<'desfazer' | 'corrigir'>('desfazer');
  const [estornoJustificativa, setEstornoJustificativa] = useState('');
  const [versao, setVersao] = useState(0);
  const [exportarDe, setExportarDe] = useState(() => `${hojeEmSaoPaulo().slice(0, 8)}01`);
  const [exportarAte, setExportarAte] = useState(() => hojeEmSaoPaulo());

  const cacambaSelecionada = cacambas.find((c) => String(c.id) === cacambaId) ?? null;
  const gruposCacambas = [
    ['Servem para esta operação', cacambas.filter((c) => cacambaServeParaAba(aba, c))],
    ['Outras', cacambas.filter((c) => !cacambaServeParaAba(aba, c))],
  ] as const;
  const localDestinoSelecionado = locais.find((l) => String(l.id) === localDestinoId) ?? null;
  const precisaMaterialInterna =
    aba === 'MOVIMENTACAO_INTERNA' &&
    cacambaSelecionada?.statusCarga === 'VAZIA' &&
    localDestinoSelecionado?.funcao === 'FIXAS';

  const recarregarDados = useCallback(() => {
    setCarregando(true);
    setErroCarga(null);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    let ativo = true;
    void Promise.all([
      fetch('/api/sessao/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      chamarProxyCliente<Cacamba[]>('/cacambas'),
      chamarProxyCliente<LocalCadastro[]>('/locais?ativo=true'),
      chamarProxyCliente<ItemResumo[]>('/materiais?ativo=true'),
      chamarProxyCliente<ItemResumo[]>('/subcontratadas?ativo=true'),
      chamarProxyCliente<Movimentacao[]>(caminhoHistorico),
    ]).then(([rMe, rCac, rLoc, rMat, rSub, rHist]) => {
      if (!ativo) return;
      if (rMe?.usuario) setUsuario(rMe.usuario as Usuario);
      const falha = [rCac, rLoc, rMat, rSub, rHist].find((r) => !r.ok);
      if (falha && !falha.ok) {
        setErroCarga(falha.mensagem);
        setCarregando(false);
        return;
      }

      if (rCac.ok) setCacambas(rCac.dados);
      if (rLoc.ok) setLocais(rLoc.dados);
      if (rMat.ok) setMateriais(rMat.dados);
      if (rSub.ok) setSubcontratadas(rSub.dados);
      if (rHist.ok) {
        setHistorico(rHist.dados);
        setTemMais(rHist.dados.length === TAMANHO_PAGINA);
        setErroMais(null);
      }
      setErroCarga(null);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [caminhoHistorico, versao]);

  async function carregarMais() {
    setCarregandoMais(true);
    setErroMais(null);
    const res = await chamarProxyCliente<Movimentacao[]>(`${caminhoHistorico}&deslocamento=${historico.length}`);
    setCarregandoMais(false);
    if (!res.ok) {
      setErroMais(res.mensagem);
      return;
    }
    setTemMais(res.dados.length === TAMANHO_PAGINA);
    // lançamento novo empurra a lista: a página seguinte pode repetir o que já está na tela
    setHistorico((atual) => {
      const vistos = new Set(atual.map((m) => m.id));
      return [...atual, ...res.dados.filter((m) => !vistos.has(m.id))];
    });
  }

  // Carrega a lista fechada de fixas substituíveis quando selecionada caçamba no retorno da compradora
  useEffect(() => {
    if (aba !== 'RETORNO_COMPRADORA' || !cacambaId) {
      return;
    }
    let ativo = true;
    void chamarProxyCliente<Cacamba[]>(
      `/movimentacoes/retorno-compradora/fixas-substituiveis?cacambaId=${encodeURIComponent(cacambaId)}`,
    ).then((res) => {
      if (ativo) setFixasSubstituiveis(res.ok ? res.dados : []);
    });
    return () => {
      ativo = false;
    };
  }, [aba, cacambaId]);

  const fixasVisiveis = aba === 'RETORNO_COMPRADORA' && cacambaId ? fixasSubstituiveis : [];

  // o AUDITOR não lança nada: sem isto ele veria um formulário que a API sempre recusa
  const abasVisiveis = usuario ? ABAS.filter((item) => podeExecutar(usuario.perfil, item.acao)) : ABAS;

  async function enviarMovimentacao(e: React.FormEvent) {
    e.preventDefault();
    setRetornoOp(null);
    if (!cacambaId) {
      setRetornoOp({ tipo: 'danger', mensagem: 'Selecione uma caçamba antes de enviar.' });
      return;
    }

    const usaPesoBruto = aba === 'RETORNO_CHEIA' || aba === 'VENDA_COLETA';
    const usaPesoNf = aba === 'RETORNO_CHEIA' || aba === 'CORRECAO_NF';
    const pesoInvalido = (usado: boolean, v: string) => usado && v.trim() !== '' && lerNumeroPtBr(v) === null;
    const usaTara = usaPesoBruto || aba === 'SAIDA_VAZIA';
    const campoInvalido = pesoInvalido(usaPesoBruto, pesoBrutoKg)
      ? 'Peso bruto'
      : pesoInvalido(usaPesoNf, pesoNfKg)
        ? 'Peso líquido da NF'
        : pesoInvalido(usaTara, taraKg ?? '')
          ? 'Tara'
          : null;
    if (campoInvalido) {
      setRetornoOp({ tipo: 'danger', mensagem: `${campoInvalido} inválido: use o formato 12.430 ou 12430,50.` });
      return;
    }

    const num = (v: string) => lerNumeroPtBr(v) ?? undefined;
    const txt = (v: string) => (v.trim() === '' ? undefined : v.trim());
    const idCacamba = Number(cacambaId);

    let rota = '';
    let corpo: Record<string, unknown> = {};

    if (aba === 'SAIDA_VAZIA') {
      rota = '/movimentacoes/saida-vazia';
      corpo = {
        cacambaId: idCacamba,
        subcontratadaId: num(subcontratadaId),
        materialId: num(materialId),
        motorista: txt(motorista),
        observacao: txt(observacao),
      };
    } else if (aba === 'RETORNO_CHEIA') {
      rota = '/movimentacoes/retorno-cheia';
      corpo = {
        cacambaId: idCacamba,
        pesoBrutoKg: num(pesoBrutoKg),
        numeroNf: txt(numeroNf),
        pesoNfKg: num(pesoNfKg),
        materialId: num(materialId),
        localDestinoId: num(localDestinoId),
        justificativa: txt(justificativa),
        motorista: txt(motorista),
        observacao: txt(observacao),
      };
    } else if (aba === 'CORRECAO_NF') {
      rota = '/movimentacoes/correcao-nf';
      corpo = {
        cacambaId: idCacamba,
        numeroNf: txt(numeroNf),
        pesoNfKg: num(pesoNfKg),
        justificativa: txt(justificativa),
        observacao: txt(observacao),
      };
    } else if (aba === 'VENDA_COLETA') {
      rota = '/movimentacoes/venda-coleta';
      corpo = {
        cacambaId: idCacamba,
        materialId: num(materialId),
        pesoBrutoKg: num(pesoBrutoKg),
        numeroNf: txt(numeroNf),
        localDestinoId: num(localDestinoId),
        motorista: txt(motorista),
        observacao: txt(observacao),
      };
    } else if (aba === 'RETORNO_COMPRADORA') {
      rota = '/movimentacoes/retorno-compradora';
      corpo = {
        cacambaId: idCacamba,
        cacambaSubstituidaId: num(cacambaSubstituidaId),
        localDestinoId: num(localDestinoId),
        motorista: txt(motorista),
        observacao: txt(observacao),
      };
    } else {
      rota = '/movimentacoes/interna';
      corpo = {
        cacambaId: idCacamba,
        localDestinoId: num(localDestinoId),
        ...(precisaMaterialInterna ? { materialId: num(materialId) } : {}),
        motorista: txt(motorista),
        observacao: txt(observacao),
      };
    }

    corpo.dataHora = dataHoraDoCampo(dataHora, dataHoraOriginal);
    if (usaTara) corpo.taraKg = num(taraKg ?? '');

    setEnviando(true);
    const res = await chamarProxyCliente<{ movimentacao: Movimentacao; avisos?: AvisoApi[] }>(rota, {
      metodo: 'POST',
      corpo,
    });
    setEnviando(false);

    if (!res.ok) {
      setRetornoOp({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }

    setRetornoOp({
      tipo: 'ok',
      mensagem: `Movimentação (${rotuloTipoOperacao(res.dados.movimentacao.tipoOperacao)}) registrada para a caçamba ${res.dados.movimentacao.cacamba.numero}.`,
      avisos: res.dados.avisos,
    });
    setPesoBrutoKg('');
    setNumeroNf('');
    setPesoNfKg('');
    setJustificativa('');
    setObservacao('');
    setCacambaSubstituidaId('');
    setDataHora('');
    setDataHoraOriginal(null);
    setTaraKg(null);
    recarregarDados();
  }

  async function confirmarNfVenda(m: Movimentacao) {
    const corrigindo = Boolean(m.numeroNf);
    if (!nfValor.trim()) {
      setRetornoOp({ tipo: 'danger', mensagem: 'Informe o número da NF da venda.' });
      return;
    }
    if (corrigindo && nfJustificativa.trim().length < 5) {
      setRetornoOp({ tipo: 'danger', mensagem: 'Informe uma justificativa com pelo menos 5 caracteres.' });
      return;
    }
    setEnviando(true);
    const res = await chamarProxyCliente<{ movimentacao: Movimentacao }>(
      `/movimentacoes/${m.id}/nf-venda${corrigindo ? '/correcao' : ''}`,
      {
        metodo: 'PATCH',
        corpo: {
          numeroNf: nfValor.trim(),
          ...(corrigindo ? { justificativa: nfJustificativa.trim() } : {}),
        },
      },
    );
    setEnviando(false);
    if (!res.ok) {
      setRetornoOp({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setNfAlvoId(null);
    setNfValor('');
    const nf = res.dados.movimentacao.numeroNf;
    setRetornoOp({ tipo: 'ok', mensagem: corrigindo ? `NF corrigida para ${nf}.` : `NF ${nf} registrada na venda.` });
    recarregarDados();
  }

  async function confirmarEstorno(m: Movimentacao, modo: 'desfazer' | 'corrigir') {
    if (estornoJustificativa.trim().length < 5) {
      setRetornoOp({ tipo: 'danger', mensagem: 'Informe uma justificativa com pelo menos 5 caracteres.' });
      return;
    }
    setEnviando(true);
    const res = await chamarProxyCliente<{ movimentacao: Movimentacao }>(`/movimentacoes/${m.id}/estorno`, {
      metodo: 'POST',
      corpo: { justificativa: estornoJustificativa.trim() },
    });
    setEnviando(false);
    if (!res.ok) {
      setRetornoOp({ tipo: 'danger', mensagem: res.mensagem });
      return;
    }
    setEstornoAlvoId(null);
    setEstornoJustificativa('');

    if (modo === 'corrigir') {
      const dados = prepararFormularioParaCorrecao(m);
      if (dados) {
        setAba(dados.aba);
        setCacambaId(dados.cacambaId);
        setSubcontratadaId(dados.subcontratadaId);
        setMaterialId(dados.materialId);
        setLocalDestinoId(dados.localDestinoId);
        setPesoBrutoKg(dados.pesoBrutoKg);
        setNumeroNf(dados.numeroNf);
        setPesoNfKg('');
        setJustificativa(dados.justificativa);
        setMotorista(dados.motorista);
        setObservacao(dados.observacao);
        setDataHora(dados.dataHora);
        setDataHoraOriginal(m.dataHora);
        setTaraKg(dados.taraKg);
        setCacambaSubstituidaId('');
        setRetornoOp({
          tipo: 'ok',
          mensagem: `Lançamento estornado para manter o histórico íntegro. Os dados da caçamba ${m.cacamba.numero} foram carregados acima: ajuste o que precisar e registre novamente.`,
        });
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        recarregarDados();
        return;
      }
    }

    setRetornoOp({
      tipo: 'ok',
      mensagem: `Lançamento desfeito para a caçamba ${res.dados.movimentacao.cacamba.numero}.`,
    });
    recarregarDados();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">Movimentações</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Lançamentos operacionais validados no servidor e trilha imutável de auditoria.
        </p>
      </div>

      {erroCarga ? <EstadoErro mensagem={erroCarga} aoTentarNovamente={recarregarDados} /> : null}
      {retornoOp ? (
        <AlertaOperacao tipo={retornoOp.tipo} mensagem={retornoOp.mensagem} avisos={retornoOp.avisos} />
      ) : null}

      {abasVisiveis.length > 0 ? (
        <section ref={formRef} className="card" aria-label="Novo lançamento">
          <div className="tabs" role="group" aria-label="Tipo de operação">
            {abasVisiveis.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={aba === item.id}
                className={aba === item.id ? 'btn-primary' : 'btn-secondary'}
                onClick={() => {
                  setAba(item.id);
                  setCacambaSubstituidaId('');
                  setRetornoOp(null);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form onSubmit={enviarMovimentacao} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="mov-cacamba">Caçamba</label>
                <select
                  id="mov-cacamba"
                  required
                  value={cacambaId}
                  onChange={(e) => {
                    setCacambaId(e.target.value);
                    setCacambaSubstituidaId('');
                    setTaraKg(null);
                  }}
                >
                  <option value="">Selecione...</option>
                  {gruposCacambas.map(([rotulo, itens]) =>
                    itens.length > 0 ? (
                      <optgroup key={rotulo} label={rotulo}>
                        {itens.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.numero} ({rotuloStatusCarga(c.statusCarga)}
                            {c.bloqueada ? ' · Bloqueada' : ''})
                          </option>
                        ))}
                      </optgroup>
                    ) : null,
                  )}
                </select>
              </div>

              {aba === 'SAIDA_VAZIA' ? (
                <div className="field">
                  <label htmlFor="mov-sub">{VOCABULARIO.unidadeExterna}</label>
                  <select
                    id="mov-sub"
                    required
                    value={subcontratadaId}
                    onChange={(e) => setSubcontratadaId(e.target.value)}
                  >
                    <option value="">Selecione...</option>
                    {subcontratadas.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba === 'SAIDA_VAZIA' || aba === 'RETORNO_CHEIA' || aba === 'VENDA_COLETA' || precisaMaterialInterna ? (
                <div className="field">
                  <label htmlFor="mov-material">
                    Material{' '}
                    {aba === 'RETORNO_CHEIA'
                      ? '(opcional, padrão: o da saída)'
                      : precisaMaterialInterna
                        ? '(obrigatório para baia de fixas)'
                        : ''}
                  </label>
                  <select
                    id="mov-material"
                    required={aba !== 'RETORNO_CHEIA'}
                    value={materialId}
                    onChange={(e) => setMaterialId(e.target.value)}
                  >
                    <option value="">Selecione...</option>
                    {materiais.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba === 'RETORNO_CHEIA' || aba === 'VENDA_COLETA' ? (
                <div className="field">
                  <label htmlFor="mov-bruto">Peso bruto (kg)</label>
                  <input
                    id="mov-bruto"
                    type="text"
                    inputMode="decimal"
                    required
                    value={pesoBrutoKg}
                    onChange={(e) => setPesoBrutoKg(e.target.value)}
                  />
                </div>
              ) : null}

              {taraKg !== null && (aba === 'SAIDA_VAZIA' || aba === 'RETORNO_CHEIA' || aba === 'VENDA_COLETA') ? (
                <div className="field">
                  <label htmlFor="mov-tara">Tara do lançamento original (kg; vazia, vale a cadastrada)</label>
                  <input
                    id="mov-tara"
                    type="text"
                    inputMode="decimal"
                    value={taraKg}
                    onChange={(e) => setTaraKg(e.target.value)}
                  />
                </div>
              ) : null}

              {aba === 'RETORNO_CHEIA' || aba === 'CORRECAO_NF' || aba === 'VENDA_COLETA' ? (
                <div className="field">
                  <label htmlFor="mov-nf">
                    Número da NF {aba === 'RETORNO_CHEIA' ? '(obrigatório)' : '(opcional)'}
                  </label>
                  <input
                    id="mov-nf"
                    type="text"
                    required={aba === 'RETORNO_CHEIA'}
                    value={numeroNf}
                    onChange={(e) => setNumeroNf(e.target.value)}
                  />
                </div>
              ) : null}

              {aba === 'RETORNO_CHEIA' || aba === 'CORRECAO_NF' ? (
                <div className="field">
                  <label htmlFor="mov-peso-nf">Peso líquido da NF (kg)</label>
                  <input
                    id="mov-peso-nf"
                    type="text"
                    inputMode="decimal"
                    required={aba === 'RETORNO_CHEIA'}
                    value={pesoNfKg}
                    onChange={(e) => setPesoNfKg(e.target.value)}
                  />
                </div>
              ) : null}

              {aba === 'RETORNO_COMPRADORA' ? (
                <div className="field">
                  <label htmlFor="mov-fixa">Fixa substituída (troca na baia, opcional)</label>
                  <select
                    id="mov-fixa"
                    value={cacambaSubstituidaId}
                    onChange={(e) => setCacambaSubstituidaId(e.target.value)}
                  >
                    <option value="">Volta para área de vazias</option>
                    {fixasVisiveis.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.numero} ({f.local?.nome ?? 'Baia'} · {f.materialAtual?.nome ?? 'Sem material'})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba !== 'SAIDA_VAZIA' && aba !== 'CORRECAO_NF' ? (
                <div className="field">
                  <label htmlFor="mov-local">
                    Local de destino{' '}
                    {aba === 'MOVIMENTACAO_INTERNA'
                      ? '(obrigatório)'
                      : aba === 'RETORNO_CHEIA'
                        ? '(obrigatório, salvo divergência acima da tolerância)'
                        : '(opcional)'}
                  </label>
                  <select
                    id="mov-local"
                    required={aba === 'MOVIMENTACAO_INTERNA'}
                    value={localDestinoId}
                    onChange={(e) => setLocalDestinoId(e.target.value)}
                  >
                    <option value="">{aba === 'RETORNO_CHEIA' ? 'Selecione...' : 'Padrão do sistema'}</option>
                    {locais.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nome}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {aba === 'RETORNO_CHEIA' || aba === 'CORRECAO_NF' ? (
                <div className="field">
                  <label htmlFor="mov-just">Justificativa (obrigatória se houver divergência)</label>
                  <input
                    id="mov-just"
                    type="text"
                    value={justificativa}
                    onChange={(e) => setJustificativa(e.target.value)}
                  />
                </div>
              ) : null}

              {aba !== 'CORRECAO_NF' ? (
                <div className="field">
                  <label htmlFor="mov-motorista">Motorista (opcional)</label>
                  <input
                    id="mov-motorista"
                    type="text"
                    value={motorista}
                    onChange={(e) => setMotorista(e.target.value)}
                  />
                </div>
              ) : null}

              <div className="field">
                <label htmlFor="mov-data">Quando aconteceu (opcional, padrão: agora)</label>
                <input
                  id="mov-data"
                  type="datetime-local"
                  step={1}
                  value={dataHora}
                  onChange={(e) => setDataHora(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="mov-obs">Observação (opcional)</label>
                <input id="mov-obs" type="text" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
              </div>
            </div>

            <div>
              <button type="submit" className="btn-primary" disabled={enviando}>
                {enviando ? 'Registrando...' : 'Registrar movimentação'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section aria-labelledby="titulo-historico">
        <h2 id="titulo-historico" style={{ fontSize: '1.25rem', marginBottom: '12px' }}>
          {soNfPendente ? 'Vendas sem NF' : 'Histórico recente'}{' '}
          {filtroCacambaId ? `(caçamba ${cacambas.find((c) => String(c.id) === filtroCacambaId)?.numero ?? ''})` : ''}
        </h2>
        {soNfPendente ? (
          <p style={{ margin: '0 0 12px' }}>
            <Link href="/movimentacoes">Ver todo o histórico</Link>
          </p>
        ) : null}

        {usuario && podeExportar(usuario.perfil) ? (
          <div
            role="group"
            aria-label="Exportar movimentações de um período"
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px', marginBottom: '16px' }}
          >
            <div className="field">
              <label htmlFor="exp-de">Exportar de</label>
              <input id="exp-de" type="date" value={exportarDe} onChange={(e) => setExportarDe(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-ate">Até</label>
              <input id="exp-ate" type="date" value={exportarAte} onChange={(e) => setExportarAte(e.target.value)} />
            </div>
            <BotaoExportar
              arquivo="movimentacoes.xlsx"
              query={`?${new URLSearchParams({ de: exportarDe, ate: exportarAte, ...(filtroCacambaId ? { cacambaId: filtroCacambaId } : {}) })}`}
            />
          </div>
        ) : null}

        {carregando ? (
          <SkeletonTabela linhas={5} />
        ) : historico.length === 0 && erroCarga ? null : historico.length === 0 ? (
          <EstadoVazio
            titulo={soNfPendente ? 'Nenhuma venda sem NF' : 'Nenhuma movimentação registrada'}
            descricao={
              soNfPendente
                ? 'Todas as vendas já têm o número da NF.'
                : 'Os lançamentos realizados aparecerão aqui em ordem da mais recente para a mais antiga.'
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data/hora</th>
                  <th>Operação</th>
                  <th>Caçamba</th>
                  <th>Origem → Destino</th>
                  <th>Líquido / NF</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((m) => {
                  const nfPendente = m.tipoOperacao === 'VENDA_COLETA' && !m.numeroNf && !m.estornada;
                  const podePreencherNf = usuario && podeExecutar(usuario.perfil, 'PREENCHER_NF_VENDA') && nfPendente;
                  const podeCorrigirNf =
                    usuario &&
                    podeExecutar(usuario.perfil, 'CORRIGIR_NF_VENDA') &&
                    m.tipoOperacao === 'VENDA_COLETA' &&
                    m.numeroNf &&
                    !m.estornada;
                  const podeEstornar =
                    usuario && podeExecutar(usuario.perfil, 'ESTORNO') && m.tipoOperacao !== 'ESTORNO';

                  return (
                    <tr key={m.id} className={nfPendente ? 'linha-pendente' : undefined}>
                      <td className="mono">{formatarDataPtBr(m.dataHora)}</td>
                      <td>
                        <span className="badge">{rotuloTipoOperacao(m.tipoOperacao)}</span>
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {m.cacamba.numero}
                      </td>
                      <td>
                        {(m.localOrigem?.nome ?? m.subcontratada?.nome ?? '-') +
                          ' → ' +
                          (m.localDestino?.nome ?? m.subcontratada?.nome ?? '-')}
                      </td>
                      <td className="mono">
                        <div>{formatarKgPtBr(m.pesoLiquidoKg)}</div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                          {m.numeroNf ? `NF ${m.numeroNf}` : nfPendente ? 'NF pendente' : '-'}
                        </div>
                      </td>
                      <td>
                        {(() => {
                          if (nfAlvoId === m.id) {
                            return (
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                <input
                                  aria-label="Número da NF da venda"
                                  className="input-inline"
                                  type="text"
                                  placeholder="Número da NF"
                                  value={nfValor}
                                  onChange={(e) => setNfValor(e.target.value)}
                                />
                                {m.numeroNf ? (
                                  <input
                                    aria-label="Justificativa para corrigir a NF"
                                    className="input-inline"
                                    type="text"
                                    placeholder="Justificativa obrigatória (mín. 5 caracteres)"
                                    value={nfJustificativa}
                                    onChange={(e) => setNfJustificativa(e.target.value)}
                                  />
                                ) : null}
                                <button
                                  type="button"
                                  className="btn-primary"
                                  disabled={enviando}
                                  onClick={() => void confirmarNfVenda(m)}
                                >
                                  Salvar NF
                                </button>
                                <button type="button" className="btn-secondary" onClick={() => setNfAlvoId(null)}>
                                  Cancelar
                                </button>
                              </div>
                            );
                          }

                          if (estornoAlvoId === m.id) {
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <input
                                  aria-label={
                                    estornoModo === 'corrigir'
                                      ? 'Justificativa para corrigir lançamento'
                                      : 'Justificativa para desfazer lançamento'
                                  }
                                  className="input-inline"
                                  type="text"
                                  placeholder="Justificativa obrigatória (mín. 5 caracteres)"
                                  value={estornoJustificativa}
                                  onChange={(e) => setEstornoJustificativa(e.target.value)}
                                />
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className={estornoModo === 'corrigir' ? 'btn-primary' : 'btn-danger'}
                                    disabled={enviando}
                                    onClick={() => void confirmarEstorno(m, estornoModo)}
                                  >
                                    {estornoModo === 'corrigir' ? 'Estornar e editar' : 'Confirmar desfazer'}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={() => setEstornoAlvoId(null)}
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          const acoesLinha: ItemMenuAcao[] = [];
                          if (podePreencherNf) {
                            acoesLinha.push({
                              label: 'Preencher NF',
                              onClick: () => {
                                setEstornoAlvoId(null);
                                setNfAlvoId(m.id);
                                setNfValor('');
                              },
                            });
                          }
                          if (podeCorrigirNf) {
                            acoesLinha.push({
                              label: 'Corrigir NF',
                              onClick: () => {
                                setEstornoAlvoId(null);
                                setNfAlvoId(m.id);
                                setNfValor(m.numeroNf ?? '');
                                setNfJustificativa('');
                              },
                            });
                          }
                          if (podeEstornar && prepararFormularioParaCorrecao(m) !== null) {
                            acoesLinha.push({
                              label: 'Corrigir lançamento',
                              onClick: () => {
                                setNfAlvoId(null);
                                setEstornoAlvoId(m.id);
                                setEstornoModo('corrigir');
                                setEstornoJustificativa('');
                              },
                            });
                          }
                          if (podeEstornar) {
                            acoesLinha.push({
                              label: 'Desfazer lançamento',
                              perigo: true,
                              onClick: () => {
                                setNfAlvoId(null);
                                setEstornoAlvoId(m.id);
                                setEstornoModo('desfazer');
                                setEstornoJustificativa('');
                              },
                            });
                          }

                          return acoesLinha.length > 0 ? (
                            <MenuAcoesLinha
                              ariaLabel={`Ações da movimentação ${m.cacamba.numero}`}
                              itens={acoesLinha}
                            />
                          ) : (
                            '-'
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {erroMais ? <EstadoErro mensagem={erroMais} /> : null}
        {temMais && !carregando ? (
          <div style={{ marginTop: '12px', textAlign: 'center' }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={carregandoMais}
              onClick={() => void carregarMais()}
            >
              {carregandoMais ? 'Carregando...' : 'Carregar mais'}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export default function MovimentacoesPage() {
  return (
    <Suspense fallback={<SkeletonTabela linhas={5} />}>
      <MovimentacoesConteudo />
    </Suspense>
  );
}
