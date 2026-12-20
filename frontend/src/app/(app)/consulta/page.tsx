'use client';

import { useState } from 'react';
import { AlertaOperacao } from '@/components/Estados';
import { chamarProxyCliente } from '@/lib/erros-api';
import { VOCABULARIO } from '@/lib/vocabulario';

interface RespostaConsulta {
  ferramenta: string;
  bloqueada: boolean;
  resposta: string;
  dados: unknown;
}

const PERGUNTAS_SUGERIDAS = [
  'Resumo geral das caçambas agora',
  'Quais caçambas estão bloqueadas por divergência de NF?',
  `Qual o estoque atual em ${VOCABULARIO.unidadesExternasMin}?`,
  'Quais caçambas estão há mais tempo fora do pátio?',
  'Quantas caçambas vazias estão no pátio?',
  'Quais caçambas cheias estão prontas para venda?',
];

export default function ConsultaPage() {
  const [pergunta, setPergunta] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<RespostaConsulta | null>(null);

  async function executarConsulta(texto: string) {
    const limpa = texto.trim();
    if (limpa.length < 3) {
      setErro('Digite uma pergunta com pelo menos 3 caracteres.');
      return;
    }

    setEnviando(true);
    setErro(null);
    const res = await chamarProxyCliente<RespostaConsulta>('/consulta-ia', {
      metodo: 'POST',
      corpo: { pergunta: limpa },
    });
    setEnviando(false);

    if (!res.ok) {
      setResultado(null);
      setErro(res.mensagem);
      return;
    }

    setResultado(res.dados);
  }

  function aoEnviar(e: React.FormEvent) {
    e.preventDefault();
    void executarConsulta(pergunta);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Consulta operacional</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
            Pergunte em português sobre pátio, bloqueios de NF e {VOCABULARIO.unidadesExternasMin}.
          </p>
        </div>
        <span className="badge badge-info mono">SOMENTE LEITURA</span>
      </div>

      <section className="card" aria-label="Formulário de consulta">
        <form onSubmit={aoEnviar} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="field">
            <label htmlFor="campo-pergunta">Pergunta</label>
            <input
              id="campo-pergunta"
              type="text"
              maxLength={400}
              placeholder="Ex.: Quais caçambas estão bloqueadas por divergência de NF?"
              value={pergunta}
              onChange={(e) => setPergunta(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="submit" className="btn-primary" disabled={enviando}>
              {enviando ? 'Consultando...' : 'Consultar'}
            </button>
            {pergunta ? (
              <button
                type="button"
                className="btn-secondary"
                disabled={enviando}
                onClick={() => {
                  setPergunta('');
                  setResultado(null);
                  setErro(null);
                }}
              >
                Limpar
              </button>
            ) : null}
          </div>
        </form>

        <div style={{ marginTop: '20px', borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
          <p className="mono" style={{ margin: '0 0 10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            PERGUNTAS RÁPIDAS
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {PERGUNTAS_SUGERIDAS.map((sugestao) => (
              <button
                key={sugestao}
                type="button"
                className="btn-secondary"
                disabled={enviando}
                onClick={() => {
                  setPergunta(sugestao);
                  void executarConsulta(sugestao);
                }}
              >
                {sugestao}
              </button>
            ))}
          </div>
        </div>
      </section>

      {erro ? <AlertaOperacao tipo="danger" mensagem={erro} /> : null}

      {resultado ? (
        <section className="card" aria-live="polite" aria-label="Resposta da consulta">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <span className={resultado.bloqueada ? 'badge badge-danger mono' : 'badge badge-ok mono'}>
              {resultado.bloqueada ? 'BLOQUEADA' : resultado.ferramenta}
            </span>
          </div>

          <p style={{ margin: 0, fontSize: '1rem', lineHeight: 1.6 }}>{resultado.resposta}</p>

          {!resultado.bloqueada && resultado.dados !== null ? (
            <details style={{ marginTop: '16px' }}>
              <summary className="mono" style={{ cursor: 'pointer', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                Ver dados estruturados (JSON)
              </summary>
              <pre
                className="mono"
                style={{
                  marginTop: '10px',
                  padding: '12px',
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '4px',
                  overflowX: 'auto',
                  fontSize: '0.8125rem',
                }}
              >
                {JSON.stringify(resultado.dados, null, 2)}
              </pre>
            </details>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
