'use client';

import { useCallback, useEffect, useState } from 'react';
import { CampoSenha } from '@/components/CampoSenha';
import { EstadoErro, SkeletonCards } from '@/components/Estados';
import { Janela } from '@/components/Janela';
import { chamarProxyCliente } from '@/lib/erros-api';
import type { Usuario } from '@/lib/tipos';

interface ConfiguracoesEmpresaDados {
  rotulosPerfis: { ADMIN: string; CONTROLE: string; LOGISTICA: string; AUDITOR: string };
  auditorVerMotoristaReal: boolean;
  painelPatioInternoAtivo: boolean;
  /** texto enquanto se digita: converter a cada tecla transforma campo vazio em 0 */
  toleranciaPesoPercent: number | string;
  diasCacambaParada: number | string;
  comparacaoPesoAtiva: boolean;
}

export default function ConfiguracoesPage() {
  const [cfg, setCfg] = useState<ConfiguracoesEmpresaDados | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [senhaReauth, setSenhaReauth] = useState('');
  const [totpReauth, setTotpReauth] = useState('');
  const [motivoPeso, setMotivoPeso] = useState('');
  const [pedirSenha, setPedirSenha] = useState(false);
  const [erroSenha, setErroSenha] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    const [rMe, res] = await Promise.all([
      fetch('/api/sessao/me', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      chamarProxyCliente<ConfiguracoesEmpresaDados>('/configuracoes'),
    ]);
    if (rMe?.usuario) setUsuario(rMe.usuario as Usuario);
    if (!res.ok) {
      setErro(res.mensagem);
      setCarregando(false);
      return;
    }
    setCfg(res.dados);
    setCarregando(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  function reautenticar() {
    return chamarProxyCliente('/auth/reautenticar', {
      metodo: 'POST',
      corpo: {
        senha: senhaReauth,
        ...(totpReauth.trim() ? { codigoTotp: totpReauth.trim() } : {}),
      },
    });
  }

  function fecharSenha() {
    setPedirSenha(false);
    setErroSenha(null);
    setSenhaReauth('');
    setTotpReauth('');
  }

  async function confirmarSenha(e: React.FormEvent) {
    e.preventDefault();
    setErroSenha(null);
    setSalvando(true);
    const reauth = await reautenticar();
    setSalvando(false);
    if (!reauth.ok) {
      setErroSenha(reauth.mensagem);
      return;
    }
    fecharSenha();
    await salvarGerais();
  }

  async function salvarGerais() {
    if (!cfg) return;
    setErro(null);
    setSucesso(null);
    setSalvando(true);
    const res = await chamarProxyCliente<ConfiguracoesEmpresaDados>('/configuracoes', {
      metodo: 'PATCH',
      corpo: {
        rotulosPerfis: cfg.rotulosPerfis,
        auditorVerMotoristaReal: cfg.auditorVerMotoristaReal,
        painelPatioInternoAtivo: cfg.painelPatioInternoAtivo,
        toleranciaPesoPercent: Number(cfg.toleranciaPesoPercent),
        diasCacambaParada: Number(cfg.diasCacambaParada),
      },
    });
    setSalvando(false);
    if (!res.ok) {
      if (res.codigo === 'REAUTENTICACAO_OBRIGATORIA') setPedirSenha(true);
      else setErro(res.mensagem);
      return;
    }
    setCfg(res.dados);
    setSucesso('Configurações atualizadas e registradas em auditoria.');
  }

  async function alternarComparacaoPeso(e: React.FormEvent) {
    e.preventDefault();
    if (!cfg) return;
    setErro(null);
    setSucesso(null);
    setSalvando(true);

    const reauth = await reautenticar();
    if (!reauth.ok) {
      setSalvando(false);
      setErro(reauth.mensagem);
      return;
    }

    const res = await chamarProxyCliente<Pick<ConfiguracoesEmpresaDados, 'comparacaoPesoAtiva'>>(
      '/configuracoes/comparacao-peso',
      {
        metodo: 'PATCH',
        corpo: { ativa: !cfg.comparacaoPesoAtiva, motivo: motivoPeso.trim() },
      },
    );
    setSalvando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setCfg({ ...cfg, comparacaoPesoAtiva: res.dados.comparacaoPesoAtiva });
    setSenhaReauth('');
    setTotpReauth('');
    setMotivoPeso('');
    setSucesso(
      res.dados.comparacaoPesoAtiva
        ? 'Comparação automática de peso ativada.'
        : 'Comparação automática de peso desativada (caçambas já bloqueadas permanecem bloqueadas).',
    );
  }

  if (usuario && usuario.perfil !== 'ADMIN') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h1 className="page-title">Configurações da empresa</h1>
        <section className="alert alert-danger" role="alert">
          Acesso restrito a administradores da empresa.
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">Configurações da empresa</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Ajuste rótulos cosméticos dos perfis, tolerância de peso, dias de alerta de parada e visibilidade do motorista
          para o auditor.
        </p>
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={cfg ? undefined : () => void carregar()} /> : null}
      {sucesso ? (
        <div className="alert alert-ok" role="status">
          {sucesso}
        </div>
      ) : null}

      {carregando ? (
        <SkeletonCards quantidade={2} />
      ) : !cfg ? null : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              return salvarGerais();
            }}
            className="card"
            style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Parâmetros e rótulos</h2>
            <div className="form-grid">
              {(['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR'] as const).map((chave) => (
                <div key={chave} className="field">
                  <label htmlFor={`rotulo-${chave}`}>Rótulo de {chave}</label>
                  <input
                    id={`rotulo-${chave}`}
                    required
                    minLength={2}
                    maxLength={40}
                    value={cfg.rotulosPerfis[chave]}
                    onChange={(e) =>
                      setCfg({ ...cfg, rotulosPerfis: { ...cfg.rotulosPerfis, [chave]: e.target.value } })
                    }
                  />
                </div>
              ))}
              <div className="field">
                <label htmlFor="tolerancia">Tolerância de peso (%)</label>
                <input
                  id="tolerancia"
                  type="number"
                  step="0.01"
                  required
                  min={0}
                  max={50}
                  value={cfg.toleranciaPesoPercent}
                  onChange={(e) => setCfg({ ...cfg, toleranciaPesoPercent: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="diasParada">Dias para alerta de caçamba parada</label>
                <input
                  id="diasParada"
                  type="number"
                  required
                  min={1}
                  max={365}
                  value={cfg.diasCacambaParada}
                  onChange={(e) => setCfg({ ...cfg, diasCacambaParada: e.target.value })}
                />
              </div>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={cfg.auditorVerMotoristaReal}
                onChange={(e) => setCfg({ ...cfg, auditorVerMotoristaReal: e.target.checked })}
              />
              <span>
                Permitir que o perfil AUDITOR veja o nome real do motorista e os textos livres: observação,
                justificativa e motivo (por padrão ficam ocultos)
              </span>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={cfg.painelPatioInternoAtivo}
                onChange={(e) => setCfg({ ...cfg, painelPatioInternoAtivo: e.target.checked })}
              />
              <span>
                Exibir indicador de Pátio interno / fixas no painel operacional (separa caçambas fixas em enchimento nas
                baias internas das unidades externas)
              </span>
            </label>

            <div>
              <button type="submit" className="btn-primary" disabled={salvando}>
                {salvando ? 'Salvando...' : 'Salvar configurações'}
              </button>
            </div>
          </form>

          <form
            onSubmit={alternarComparacaoPeso}
            className="card"
            style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Comparação de peso e bloqueio por NF</h2>
              <span className={cfg.comparacaoPesoAtiva ? 'badge badge-ok mono' : 'badge badge-warn mono'}>
                {cfg.comparacaoPesoAtiva ? 'ATIVA' : 'DESATIVADA'}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Ação sensível: exige reautenticação e motivo auditado. Desativar não desbloqueia caçambas já bloqueadas.
            </p>
            <div className="form-grid">
              <CampoSenha
                id="senhaReauth"
                rotulo="Sua senha"
                autoComplete="current-password"
                maxLength={72}
                value={senhaReauth}
                onChange={(e) => setSenhaReauth(e.target.value)}
              />
              <div className="field">
                <label htmlFor="totpReauth">Código de 6 dígitos do autenticador</label>
                <input
                  id="totpReauth"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={totpReauth}
                  onChange={(e) => setTotpReauth(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="motivoPeso">Motivo (mínimo 5 caracteres)</label>
                <input
                  id="motivoPeso"
                  required
                  minLength={5}
                  maxLength={300}
                  value={motivoPeso}
                  onChange={(e) => setMotivoPeso(e.target.value)}
                />
              </div>
            </div>
            <div>
              <button
                type="submit"
                className={cfg.comparacaoPesoAtiva ? 'btn-danger' : 'btn-primary'}
                disabled={salvando}
              >
                {cfg.comparacaoPesoAtiva ? 'Desativar comparação de peso' : 'Ativar comparação de peso'}
              </button>
            </div>
          </form>
        </>
      )}

      {pedirSenha ? (
        <Janela
          rotulo="Confirmar senha"
          larguraMaxima="440px"
          aoFechar={() => {
            if (!salvando) fecharSenha();
          }}
        >
          <form onSubmit={confirmarSenha} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Salvar configurações</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Mudar a tolerância de peso ou o que o auditor vê exige confirmar sua senha.
            </p>
            {erroSenha ? <EstadoErro mensagem={erroSenha} /> : null}
            <CampoSenha
              id="cfgSenha"
              rotulo="Sua senha"
              autoComplete="current-password"
              autoFocus
              maxLength={72}
              value={senhaReauth}
              onChange={(e) => setSenhaReauth(e.target.value)}
            />
            <div className="field">
              <label htmlFor="cfgTotp">Código de 6 dígitos do autenticador</label>
              <input
                id="cfgTotp"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={totpReauth}
                onChange={(e) => setTotpReauth(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="submit" className="btn-primary" disabled={salvando}>
                {salvando ? 'Confirmando...' : 'Confirmar e salvar'}
              </button>
              <button type="button" className="btn-secondary" disabled={salvando} onClick={fecharSenha}>
                Cancelar
              </button>
            </div>
          </form>
        </Janela>
      ) : null}
    </div>
  );
}
