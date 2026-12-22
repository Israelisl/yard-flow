'use client';

import { useCallback, useEffect, useState } from 'react';
import { EstadoErro, SkeletonCards } from '@/components/Estados';
import { chamarProxyCliente } from '@/lib/erros-api';

interface ConfiguracoesEmpresaDados {
  rotulosPerfis: { ADMIN: string; CONTROLE: string; LOGISTICA: string; AUDITOR: string };
  auditorVerMotoristaReal: boolean;
  painelPatioInternoAtivo: boolean;
  toleranciaPesoPercent: number;
  diasCacambaParada: number;
  comparacaoPesoAtiva: boolean;
}

interface MotoristaApelidos {
  id: number;
  nome: string;
  pseudonimo: string;
  apelidos: string[];
}

function ApelidosMotoristas() {
  const [lista, setLista] = useState<MotoristaApelidos[] | null>(null);
  const [textos, setTextos] = useState<Record<number, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    const res = await chamarProxyCliente<MotoristaApelidos[]>('/configuracoes/motoristas');
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setLista(res.dados);
    setTextos(Object.fromEntries(res.dados.map((m) => [m.id, m.apelidos.join(', ')])));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  async function salvar(e: React.FormEvent, m: MotoristaApelidos) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    setSalvando(true);
    const apelidos = (textos[m.id] ?? '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    const res = await chamarProxyCliente(`/configuracoes/motoristas/${m.id}`, { metodo: 'PATCH', corpo: { apelidos } });
    setSalvando(false);
    if (res.ok) setAviso(`Apelidos de ${m.nome} salvos.`);
    else setErro(res.mensagem);
  }

  return (
    <section className="card" aria-labelledby="titulo-apelidos" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <h2 id="titulo-apelidos" style={{ margin: 0, fontSize: '1.2rem' }}>
        Apelidos dos motoristas
      </h2>
      <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
        O auditor vê um código no lugar do nome e não vê as observações. Cadastre os apelidos usados nas justificativas
        para que também sejam ocultados. Separe por vírgula.
      </p>
      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={() => void carregar()} /> : null}
      {aviso ? (
        <div className="alert alert-ok" role="status">
          {aviso}
        </div>
      ) : null}
      {lista?.length === 0 ? <p style={{ margin: 0 }}>Nenhum motorista lançado ainda.</p> : null}
      {lista?.map((m) => (
        <form key={m.id} onSubmit={(e) => void salvar(e, m)} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor={`apelidos-${m.id}`}>
              <span style={{ textTransform: 'capitalize' }}>{m.nome}</span> ({m.pseudonimo})
            </label>
            <input
              id={`apelidos-${m.id}`}
              value={textos[m.id] ?? ''}
              onChange={(e) => setTextos({ ...textos, [m.id]: e.target.value })}
            />
          </div>
          <button type="submit" className="btn-secondary" disabled={salvando} aria-label={`Salvar apelidos de ${m.nome}`}>
            Salvar
          </button>
        </form>
      ))}
    </section>
  );
}

export default function ConfiguracoesPage() {
  const [cfg, setCfg] = useState<ConfiguracoesEmpresaDados | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [senhaReauth, setSenhaReauth] = useState('');
  const [totpReauth, setTotpReauth] = useState('');
  const [motivoPeso, setMotivoPeso] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    const res = await chamarProxyCliente<ConfiguracoesEmpresaDados>('/configuracoes');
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

  async function salvarGerais(e: React.FormEvent) {
    e.preventDefault();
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
      setErro(res.mensagem);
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

    const reauth = await chamarProxyCliente('/auth/reautenticar', {
      metodo: 'POST',
      corpo: {
        senha: senhaReauth,
        ...(totpReauth.trim() ? { codigoTotp: totpReauth.trim() } : {}),
      },
    });
    if (!reauth.ok) {
      setSalvando(false);
      setErro(reauth.mensagem);
      return;
    }

    const res = await chamarProxyCliente<ConfiguracoesEmpresaDados>('/configuracoes/comparacao-peso', {
      metodo: 'PATCH',
      corpo: { ativa: !cfg.comparacaoPesoAtiva, motivo: motivoPeso.trim() },
    });
    setSalvando(false);
    if (!res.ok) {
      setErro(res.mensagem);
      return;
    }
    setCfg(res.dados);
    setSenhaReauth('');
    setTotpReauth('');
    setMotivoPeso('');
    setSucesso(
      res.dados.comparacaoPesoAtiva
        ? 'Comparação automática de peso ativada.'
        : 'Comparação automática de peso desativada (caçambas já bloqueadas permanecem bloqueadas).',
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">Configurações da empresa</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
          Ajuste rótulos cosméticos dos perfis, tolerância de peso, dias de alerta de parada e visibilidade do
          motorista para o auditor.
        </p>
      </div>

      {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={() => void carregar()} /> : null}
      {sucesso ? (
        <div className="alert alert-ok" role="status">
          {sucesso}
        </div>
      ) : null}

      {carregando || !cfg ? (
        <SkeletonCards quantidade={2} />
      ) : (
        <>
          <form onSubmit={salvarGerais} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                  step="0.5"
                  min={0}
                  max={50}
                  value={cfg.toleranciaPesoPercent}
                  onChange={(e) => setCfg({ ...cfg, toleranciaPesoPercent: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label htmlFor="diasParada">Dias para alerta de caçamba parada</label>
                <input
                  id="diasParada"
                  type="number"
                  min={1}
                  max={365}
                  value={cfg.diasCacambaParada}
                  onChange={(e) => setCfg({ ...cfg, diasCacambaParada: Number(e.target.value) })}
                />
              </div>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={cfg.auditorVerMotoristaReal}
                onChange={(e) => setCfg({ ...cfg, auditorVerMotoristaReal: e.target.checked })}
              />
              <span>Permitir que o perfil AUDITOR veja o nome real do motorista e as observações (por padrão vê pseudônimo)</span>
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Comparação de peso e bloqueio por NF</h2>
              <span className={cfg.comparacaoPesoAtiva ? 'badge badge-ok mono' : 'badge badge-warn mono'}>
                {cfg.comparacaoPesoAtiva ? 'ATIVA' : 'DESATIVADA'}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Ação sensível: exige reautenticação e motivo auditado. Desativar não desbloqueia caçambas já bloqueadas.
            </p>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="senhaReauth">Sua senha atual</label>
                <input
                  id="senhaReauth"
                  type="password"
                  required
                  value={senhaReauth}
                  onChange={(e) => setSenhaReauth(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="totpReauth">Código TOTP (se MFA ativo)</label>
                <input
                  id="totpReauth"
                  inputMode="numeric"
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
              <button type="submit" className={cfg.comparacaoPesoAtiva ? 'btn-danger' : 'btn-primary'} disabled={salvando}>
                {cfg.comparacaoPesoAtiva ? 'Desativar comparação de peso' : 'Ativar comparação de peso'}
              </button>
            </div>
          </form>

          <ApelidosMotoristas />
        </>
      )}
    </div>
  );
}
