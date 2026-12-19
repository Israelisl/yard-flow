import type { AvisoApi } from '@/lib/tipos';

export function SkeletonCards({ quantidade = 4 }: { quantidade?: number }) {
  return (
    <div className="grid-status" aria-busy="true" aria-label="Carregando indicadores">
      {Array.from({ length: quantidade }).map((_, i) => (
        <div key={i} className="card">
          <div className="skeleton" style={{ width: '40%', height: '16px', marginBottom: '12px' }} />
          <div className="skeleton" style={{ width: '55%', height: '32px', marginBottom: '8px' }} />
          <div className="skeleton" style={{ width: '75%', height: '14px' }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTabela({ linhas = 5 }: { linhas?: number }) {
  return (
    <div className="card" aria-busy="true" aria-label="Carregando tabela">
      {Array.from({ length: linhas }).map((_, i) => (
        <div key={i} className="skeleton" style={{ width: '100%', height: '24px', marginBottom: '12px' }} />
      ))}
    </div>
  );
}

export function EstadoVazio({
  titulo,
  descricao,
  acao,
}: {
  titulo: string;
  descricao: string;
  acao?: React.ReactNode;
}) {
  return (
    <section className="card" role="status">
      <h2 style={{ marginTop: 0, fontSize: '1.125rem' }}>{titulo}</h2>
      <p style={{ color: 'var(--text-muted)', marginBottom: acao ? '16px' : 0 }}>{descricao}</p>
      {acao}
    </section>
  );
}

export function EstadoErro({ mensagem, aoTentarNovamente }: { mensagem: string; aoTentarNovamente?: () => void }) {
  return (
    <section className="alert alert-danger" role="alert">
      <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{mensagem}</p>
      {aoTentarNovamente ? (
        <button type="button" className="btn-secondary" onClick={aoTentarNovamente}>
          Tentar novamente
        </button>
      ) : null}
    </section>
  );
}

export function AlertaOperacao({
  tipo,
  mensagem,
  avisos,
}: {
  tipo: 'ok' | 'danger';
  mensagem: string;
  avisos?: AvisoApi[];
}) {
  return (
    <div className={tipo === 'ok' ? 'alert alert-ok' : 'alert alert-danger'} role={tipo === 'ok' ? 'status' : 'alert'}>
      <p style={{ margin: 0, fontWeight: 600 }}>{mensagem}</p>
      {avisos && avisos.length > 0 ? (
        <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>
          {avisos.map((aviso) => (
            <li key={`${aviso.codigo}-${aviso.mensagem}`}>
              <span className="mono">{aviso.codigo}</span>: {aviso.mensagem}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
