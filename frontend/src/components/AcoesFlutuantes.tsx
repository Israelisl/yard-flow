'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { chamarProxyCliente } from '@/lib/erros-api';
import { VOCABULARIO } from '@/lib/vocabulario';

type Canto = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

const CHAVE_CANTO = 'yard-flow-consulta-canto';
const CANTOS_VALIDOS: readonly Canto[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
const LIMITE_ARRASTE_PX = 6;

interface RespostaConsulta {
  ferramenta: string;
  bloqueada: boolean;
  resposta: string;
  dados: unknown;
}

interface MensagemChat {
  id: number;
  autor: 'usuario' | 'sistema';
  texto: string;
  ferramenta?: string;
  bloqueada?: boolean;
  erro?: boolean;
  dados?: unknown;
}

const SUGESTOES_RAPIDAS = [
  'Resumo geral das caçambas',
  'Caçambas bloqueadas por NF',
  `Estoque em ${VOCABULARIO.unidadesExternasMin}`,
  'Caçambas há mais tempo fora',
];

function calcularCantoMaisProximo(x: number, y: number): Canto {
  const metadeX = window.innerWidth / 2;
  const metadeY = window.innerHeight / 2;
  const vertical = y < metadeY ? 'top' : 'bottom';
  const horizontal = x < metadeX ? 'left' : 'right';
  return `${vertical}-${horizontal}` as Canto;
}

export function AcoesFlutuantes() {
  const pathname = usePathname();
  const [mostrarTopo, setMostrarTopo] = useState(false);
  const [chatAberto, setChatAberto] = useState(false);
  const [canto, setCanto] = useState<Canto>('bottom-right');
  const [posicaoArraste, setPosicaoArraste] = useState<{ x: number; y: number } | null>(null);
  const [autenticado, setAutenticado] = useState<boolean | null>(null);
  const [pergunta, setPergunta] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensagens, setMensagens] = useState<MensagemChat[]>([]);

  const fimListaRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const contadorIdRef = useRef(1);
  const arrasteRef = useRef<{
    pointerId: number;
    inicioX: number;
    inicioY: number;
    arrastou: boolean;
  } | null>(null);
  const ignorarProximoClickRef = useRef(false);

  const ocultarConsulta = pathname === '/login';

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(CHAVE_CANTO);
      if (salvo && CANTOS_VALIDOS.includes(salvo as Canto)) {
        // Sincroniza preferência visual local do usuário após hidratação.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCanto(salvo as Canto);
      }
    } catch {
      // Ignora indisponibilidade de storage
    }
  }, []);

  useEffect(() => {
    function aoRolar() {
      setMostrarTopo(window.scrollY > 240);
    }
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => window.removeEventListener('scroll', aoRolar);
  }, []);

  useEffect(() => {
    if (!chatAberto) return;

    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') setChatAberto(false);
    }
    window.addEventListener('keydown', aoTeclar);

    let ativo = true;
    void fetch('/api/sessao/me', { cache: 'no-store' })
      .then((r) => {
        if (ativo) setAutenticado(r.ok);
      })
      .catch(() => {
        if (ativo) setAutenticado(false);
      });

    return () => {
      ativo = false;
      window.removeEventListener('keydown', aoTeclar);
    };
  }, [chatAberto]);

  useEffect(() => {
    if (chatAberto && autenticado) {
      inputRef.current?.focus();
    }
  }, [chatAberto, autenticado]);

  useEffect(() => {
    if (chatAberto) {
      fimListaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [mensagens, enviando, chatAberto]);

  function subirAoTopo() {
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduzir ? 'auto' : 'smooth' });
  }

  function aoPressionarLupa(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrasteRef.current = {
      pointerId: e.pointerId,
      inicioX: e.clientX,
      inicioY: e.clientY,
      arrastou: false,
    };
  }

  function aoMoverLupa(e: React.PointerEvent<HTMLButtonElement>) {
    const estado = arrasteRef.current;
    if (!estado || estado.pointerId !== e.pointerId) return;

    const dx = e.clientX - estado.inicioX;
    const dy = e.clientY - estado.inicioY;
    if (!estado.arrastou && Math.hypot(dx, dy) >= LIMITE_ARRASTE_PX) {
      estado.arrastou = true;
      setChatAberto(false);
    }

    if (estado.arrastou) {
      const x = Math.min(Math.max(e.clientX, 32), window.innerWidth - 32);
      const y = Math.min(Math.max(e.clientY, 32), window.innerHeight - 32);
      setPosicaoArraste({ x, y });
    }
  }

  function finalizarArraste(e: React.PointerEvent<HTMLButtonElement>) {
    const estado = arrasteRef.current;
    if (!estado || estado.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (estado.arrastou) {
      ignorarProximoClickRef.current = true;
      const novoCanto = calcularCantoMaisProximo(e.clientX, e.clientY);
      setCanto(novoCanto);
      setPosicaoArraste(null);
      try {
        window.localStorage.setItem(CHAVE_CANTO, novoCanto);
      } catch {
        // Ignora indisponibilidade de storage
      }
    }

    arrasteRef.current = null;
  }

  function aoClicarLupa() {
    if (ignorarProximoClickRef.current) {
      ignorarProximoClickRef.current = false;
      return;
    }
    setChatAberto((v) => !v);
  }

  async function enviarPergunta(textoBruto: string) {
    const limpa = textoBruto.trim();
    if (limpa.length < 3 || enviando) return;

    const idUsuario = contadorIdRef.current++;
    setMensagens((prev) => [...prev, { id: idUsuario, autor: 'usuario', texto: limpa }]);
    setPergunta('');
    setEnviando(true);

    const res = await chamarProxyCliente<RespostaConsulta>('/consulta-ia', {
      metodo: 'POST',
      corpo: { pergunta: limpa },
    });
    setEnviando(false);

    const idSistema = contadorIdRef.current++;
    if (!res.ok) {
      if (res.status === 401) {
        setAutenticado(false);
      }
      setMensagens((prev) => [...prev, { id: idSistema, autor: 'sistema', texto: res.mensagem, erro: true }]);
      return;
    }

    setMensagens((prev) => [
      ...prev,
      {
        id: idSistema,
        autor: 'sistema',
        texto: res.dados.resposta,
        ferramenta: res.dados.ferramenta,
        bloqueada: res.dados.bloqueada,
        dados: res.dados.dados,
      },
    ]);
  }

  function aoSubmeter(e: React.FormEvent) {
    e.preventDefault();
    void enviarPergunta(pergunta);
  }

  const retornoLogin = pathname && pathname.startsWith('/') ? encodeURIComponent(pathname) : '%2Fdashboard';
  const estiloArraste = posicaoArraste
    ? { left: `${posicaoArraste.x}px`, top: `${posicaoArraste.y}px`, right: 'auto', bottom: 'auto' }
    : undefined;
  const topoDeslocado = !ocultarConsulta && canto === 'bottom-right' && !posicaoArraste;

  return (
    <>
      {mostrarTopo ? (
        <div className={topoDeslocado ? 'fab-topo-wrap fab-topo-wrap-acima' : 'fab-topo-wrap'}>
          <div className="fab-item">
            <span className="fab-tooltip mono" role="tooltip">
              Voltar ao topo
            </span>
            <button type="button" className="fab-btn" aria-label="Voltar ao topo" onClick={subirAoTopo}>
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M12 19V5M5 12l7-7 7 7" strokeLinecap="square" strokeLinejoin="miter" />
              </svg>
            </button>
          </div>
        </div>
      ) : null}

      {!ocultarConsulta ? (
        <div
          className={
            posicaoArraste
              ? 'fab-consulta-root fab-consulta-arrastando'
              : `fab-consulta-root fab-canto-${canto}`
          }
          style={estiloArraste}
          aria-live="off"
        >
          {chatAberto && !posicaoArraste ? (
            <section
              id="painel-consulta-flutuante"
              role="dialog"
              aria-label="Consulta operacional"
              className={`chat-consulta chat-balao-${canto}`}
            >
              <header className="chat-consulta-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="chat-consulta-title">Consulta operacional</span>
                  <span className="badge badge-info mono" style={{ fontSize: '0.6875rem', borderRadius: '9999px' }}>
                    SOMENTE LEITURA
                  </span>
                </div>
                <button
                  type="button"
                  className="chat-consulta-close"
                  aria-label="Fechar consulta"
                  onClick={() => setChatAberto(false)}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                  </svg>
                </button>
              </header>

              {autenticado === false ? (
                <div className="chat-consulta-body" style={{ justifyContent: 'center', gap: '12px' }}>
                  <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--text)' }}>
                    Entre na sua conta para consultar caçambas, bloqueios de NF e {VOCABULARIO.unidadesExternasMin} em
                    tempo real.
                  </p>
                  <div>
                    <Link
                      href={`/login?retorno=${retornoLogin}`}
                      className="btn-primary"
                      style={{ borderRadius: '9999px' }}
                      onClick={() => setChatAberto(false)}
                    >
                      Entrar para consultar
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  <div className="chat-consulta-body">
                    {mensagens.length === 0 ? (
                      <div className="chat-consulta-empty">
                        <p style={{ margin: '0 0 12px', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                          Pergunte sobre pátio, bloqueios de NF ou {VOCABULARIO.unidadesExternasMin}. Nenhuma consulta
                          altera dados.
                        </p>
                        <div className="chat-consulta-chips">
                          {SUGESTOES_RAPIDAS.map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              className="chat-chip"
                              disabled={enviando || autenticado === null}
                              onClick={() => void enviarPergunta(sug)}
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="chat-consulta-messages">
                        {mensagens.map((m) => (
                          <div
                            key={m.id}
                            className={
                              m.autor === 'usuario'
                                ? 'chat-msg chat-msg-user'
                                : m.erro || m.bloqueada
                                  ? 'chat-msg chat-msg-danger'
                                  : 'chat-msg chat-msg-bot'
                            }
                          >
                            {m.ferramenta && !m.bloqueada ? (
                              <span className="mono chat-msg-tag">{m.ferramenta}</span>
                            ) : null}
                            <p style={{ margin: 0 }}>{m.texto}</p>
                            {m.autor === 'sistema' &&
                            !m.bloqueada &&
                            !m.erro &&
                            m.dados !== undefined &&
                            m.dados !== null ? (
                              <details style={{ marginTop: '8px' }}>
                                <summary
                                  className="mono"
                                  style={{ cursor: 'pointer', fontSize: '0.75rem', color: 'var(--text-muted)' }}
                                >
                                  Ver dados (JSON)
                                </summary>
                                <pre className="mono chat-msg-json">{JSON.stringify(m.dados, null, 2)}</pre>
                              </details>
                            ) : null}
                          </div>
                        ))}
                        {enviando ? (
                          <div className="chat-msg chat-msg-bot">
                            <span className="mono" style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                              Consultando...
                            </span>
                          </div>
                        ) : null}
                        <div ref={fimListaRef} />
                      </div>
                    )}
                  </div>

                  <form onSubmit={aoSubmeter} className="chat-consulta-form">
                    <input
                      ref={inputRef}
                      type="text"
                      maxLength={400}
                      aria-label="Digite sua pergunta operacional"
                      placeholder="Pergunte sobre caçambas, NF..."
                      value={pergunta}
                      onChange={(e) => setPergunta(e.target.value)}
                      disabled={enviando || autenticado === null}
                    />
                    <button
                      type="submit"
                      className="btn-primary chat-enviar-btn"
                      disabled={enviando || pergunta.trim().length < 3 || autenticado === null}
                    >
                      Enviar
                    </button>
                  </form>
                </>
              )}
            </section>
          ) : null}

          <div className="fab-item">
            {!posicaoArraste ? (
              <span
                className={
                  canto.endsWith('left') ? 'fab-tooltip fab-tooltip-direita mono' : 'fab-tooltip mono'
                }
                role="tooltip"
              >
                {chatAberto ? 'Fechar consulta' : 'Faça uma consulta'}
              </span>
            ) : null}
            <button
              type="button"
              className="fab-btn fab-btn-round fab-btn-accent"
              aria-label={chatAberto ? 'Fechar consulta' : 'Faça uma consulta (arraste para mudar de canto)'}
              aria-expanded={chatAberto}
              aria-controls="painel-consulta-flutuante"
              onPointerDown={aoPressionarLupa}
              onPointerMove={aoMoverLupa}
              onPointerUp={finalizarArraste}
              onPointerCancel={finalizarArraste}
              onClick={aoClicarLupa}
            >
              {chatAberto ? (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              ) : (
                <svg
                  width="21"
                  height="21"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.8-3.8" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
