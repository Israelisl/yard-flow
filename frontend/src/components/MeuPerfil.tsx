'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CadastroAutenticador } from '@/components/CadastroAutenticador';
import { CampoSenha } from '@/components/CampoSenha';
import { FormularioTrocaSenha } from '@/components/FormularioTrocaSenha';
import { chamarProxyCliente } from '@/lib/api-navegador';
import type { Usuario } from '@/lib/tipos';

const ESTILO_SECAO = { display: 'flex', flexDirection: 'column', gap: '14px' } as const;
const ESTILO_TITULO = { margin: 0, fontSize: '1.2rem' };
const ESTILO_TEXTO = { margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' };

export function MeuPerfil({ usuario }: { usuario: Usuario }) {
  const router = useRouter();
  const [senhaTrocada, setSenhaTrocada] = useState(false);

  function aoTrocarSenha() {
    if (usuario.mfaAtivo) {
      // a sessão nova ainda não passou pelo segundo fator
      router.replace('/primeiro-acesso');
      router.refresh();
      return;
    }
    setSenhaTrocada(true);
  }

  const dados = [
    ['Nome', usuario.nome],
    ['E-mail', usuario.email],
    ['Empresa', usuario.empresa ?? '-'],
    ['Tipo de acesso', usuario.perfil],
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '640px' }}>
      <h1 className="page-title">Meu perfil</h1>

      <section className="card" aria-labelledby="titulo-dados" style={ESTILO_SECAO}>
        <h2 id="titulo-dados" style={ESTILO_TITULO}>
          Seus dados
        </h2>
        <dl className="form-grid" style={{ margin: 0 }}>
          {dados.map(([rotulo, valor]) => (
            <div key={rotulo}>
              <dt style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>{rotulo}</dt>
              <dd style={{ margin: 0, fontWeight: 600, overflowWrap: 'anywhere' }}>{valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card" aria-labelledby="titulo-senha" style={ESTILO_SECAO}>
        <h2 id="titulo-senha" style={ESTILO_TITULO}>
          Alterar senha
        </h2>
        <p style={ESTILO_TEXTO}>
          Ao salvar, os outros aparelhos conectados à sua conta são desconectados.
          {usuario.mfaAtivo ? ' Neste aparelho, será pedido o código do autenticador.' : null}
        </p>
        {senhaTrocada ? (
          <div className="alert alert-ok" role="status">
            Senha atualizada. Os outros aparelhos foram desconectados.
          </div>
        ) : (
          <FormularioTrocaSenha rotuloAtual="Senha atual" aoTrocar={aoTrocarSenha} />
        )}
      </section>

      <SecaoAutenticador ativo={Boolean(usuario.mfaAtivo)} />
    </div>
  );
}

function SecaoAutenticador({ ativo }: { ativo: boolean }) {
  const [etapa, setEtapa] = useState<'inicio' | 'confirmar' | 'concluido'>('inicio');
  const [segredo, setSegredo] = useState<string | null>(null);
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function voltarAoInicio() {
    setEtapa('inicio');
    setSenha('');
    setCodigo('');
    setErro(null);
  }

  async function gerarChaveNova(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const identidade = await chamarProxyCliente('/auth/reautenticar', {
      metodo: 'POST',
      corpo: { senha, codigoTotp: codigo.trim() },
    });
    const res = identidade.ok
      ? await chamarProxyCliente<{ segredo: string }>('/auth/mfa/reconfigurar', { metodo: 'POST' })
      : identidade;
    setEnviando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setSenha('');
    setCodigo('');
    setSegredo(res.dados.segredo);
  }

  return (
    <section className="card" aria-label="Autenticador" style={ESTILO_SECAO}>
      {segredo ? (
        <CadastroAutenticador
          segredo={segredo}
          titulo="Cadastrar o aparelho novo"
          nivelTitulo="h2"
          rotuloConfirmar="Concluir troca"
          rotuloConcluir="Já guardei os códigos"
          aoConcluir={() => {
            setSegredo(null);
            setEtapa('concluido');
          }}
        />
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h2 style={ESTILO_TITULO}>Autenticador</h2>
            <span className={ativo ? 'badge badge-ok' : 'badge badge-info'}>{ativo ? 'Ativo' : 'Não ativado'}</span>
          </div>
          {etapa === 'concluido' ? (
            <div className="alert alert-ok" role="status">
              Autenticador trocado. O aparelho anterior não gera mais códigos válidos.
            </div>
          ) : null}
          {!ativo ? (
            <p style={ESTILO_TEXTO}>Sua conta entra só com a senha.</p>
          ) : etapa === 'confirmar' ? (
            <form onSubmit={gerarChaveNova} style={ESTILO_SECAO}>
              <p style={ESTILO_TEXTO}>
                Confirme sua identidade. O aparelho atual continua valendo até você concluir a troca.
              </p>
              <CampoSenha
                id="senhaAutenticador"
                rotulo="Sua senha"
                autoComplete="current-password"
                autoFocus
                maxLength={72}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
              <div className="field">
                <label htmlFor="codigoAparelhoAtual">Código de 6 dígitos do aparelho atual</label>
                <input
                  id="codigoAparelhoAtual"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                />
              </div>
              {erro ? (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
                  {erro}
                </div>
              ) : null}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="submit" className="btn-primary" disabled={enviando}>
                  {enviando ? 'Confirmando...' : 'Continuar'}
                </button>
                <button type="button" className="btn-secondary" disabled={enviando} onClick={voltarAoInicio}>
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <>
              <p style={ESTILO_TEXTO}>
                Tenha o aparelho atual em mãos: a troca pede um código dele. Os outros aparelhos conectados à sua conta
                são desconectados.
              </p>
              <button
                type="button"
                className="btn-secondary"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setEtapa('confirmar')}
              >
                Trocar de aparelho
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
