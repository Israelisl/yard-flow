interface PerfilResumo {
  codigo: string;
  nome: string;
  descricao: string;
  escopo: string;
}

const PERFIS_OPERACIONAIS: readonly PerfilResumo[] = [
  {
    codigo: 'ADMIN',
    nome: 'Administrador',
    descricao: 'Configura a operação da empresa, gerencia usuários e define tolerância de peso e rótulos internos.',
    escopo: 'Gestão completa da empresa',
  },
  {
    codigo: 'CONTROLE',
    nome: 'Controle e balança',
    descricao: 'Acompanha pesagens, corrige divergências de NF, libera bloqueios, realiza estornos e exporta relatórios.',
    escopo: 'Conferência, estorno e exportação',
  },
  {
    codigo: 'LOGISTICA',
    nome: 'Logística e pátio',
    descricao: 'Registra saídas, retornos, movimentações internas, vendas/coletas e preenchimento de NF pendente.',
    escopo: 'Movimentação sem editar histórico',
  },
  {
    codigo: 'AUDITOR',
    nome: 'Auditor',
    descricao: 'Consulta painel, histórico, relatórios e chat operacional em modo somente leitura, sem alterar registros.',
    escopo: 'Leitura e acompanhamento',
  },
];

export function SecaoPerfis() {
  return (
    <section id="perfis" aria-labelledby="titulo-perfis" className="home-secao-divisoria">
      <div style={{ marginBottom: '24px' }}>
        <span className="hero-eyebrow mono" style={{ marginBottom: '4px' }}>
          Responsabilidades claras
        </span>
        <h2 id="titulo-perfis" style={{ margin: 0 }}>
          Quatro perfis alinhados à rotina
        </h2>
      </div>

      <div className="perfis-grid">
        {PERFIS_OPERACIONAIS.map((perfil) => (
          <article key={perfil.codigo} tabIndex={0} className="perfil-card">
            <span className="perfil-codigo mono">{perfil.codigo}</span>
            <h3 className="perfil-titulo">{perfil.nome}</h3>
            <p className="perfil-desc">{perfil.descricao}</p>
            <span className="perfil-escopo mono">{perfil.escopo}</span>
            <span className="perfil-sublinhado" aria-hidden="true" />
          </article>
        ))}
      </div>
    </section>
  );
}
