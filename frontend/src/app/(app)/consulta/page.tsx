'use client';

import { useState } from 'react';
import { AlertaOperacao } from '@/components/Estados';
import { chamarProxyCliente } from '@/lib/erros-api';
import { VOCABULARIO } from '@/lib/vocabulario';

interface RespostaConsulta {
  ferramenta: string;
  bloqueada: boolean;
  resposta: string;
}

const ROTULOS_FERRAMENTA: Record<string, string> = {
  RESUMO_GERAL: 'Resumo geral',
  CACAMBAS_BLOQUEADAS: 'Bloqueadas por NF',
  MAIS_TEMPO_FORA: 'Há mais tempo fora',
  ESTOQUE_EXTERNO: `Estoque em ${VOCABULARIO.unidadesExternasMin}`,
  CACAMBAS_VAZIAS: 'Caçambas vazias',
  CACAMBAS_CHEIAS: 'Cheias para venda',
  COLETAS_PROGRAMADAS: 'Coletas programadas',
  PARADAS_HA_MAIS_DE_N_DIAS: 'Paradas há mais dias',
  COLETADAS_SEM_NF_VENDA: 'Coletadas sem NF de venda',
};

const PERGUNTAS_SUGERIDAS = [
  'Resumo geral das caçambas agora',
  'Quais caçambas estão bloqueadas por divergência de NF?',
  `Qual o estoque atual em ${VOCABULARIO.unidadesExternasMin}?`,
  'Quais caçambas estão há mais tempo fora do pátio?',
  'Quais coletas estão programadas?',
  'Quais caçambas estão paradas há mais de 15 dias?',
  'Quais caçambas coletadas estão sem NF de venda?',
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
          <h1 className="page-title">Consulta operacional</h1>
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
            <span className={resultado.bloqueada ? 'badge badge-danger' : 'badge badge-ok'}>
              {resultado.bloqueada
                ? 'Consulta não permitida'
                : (ROTULOS_FERRAMENTA[resultado.ferramenta] ?? 'Resultado da consulta')}
            </span>
          </div>

          <p style={{ margin: 0, fontSize: '1rem', lineHeight: 1.6 }}>{resultado.resposta}</p>
        </section>
      ) : null}
    </div>
  );
}
