'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { CanalSuporteFeedback } from '@/components/CanalSuporteFeedback';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';
import type { Usuario } from '@/lib/tipos';

const ITENS_NAV = [
  { href: '/', label: 'Início' },
  { href: '/dashboard', label: 'Painel' },
  { href: '/cacambas', label: 'Caçambas' },
  { href: '/movimentacoes', label: 'Movimentações' },
  { href: '/programacoes', label: 'Programações' },
  { href: '/consulta', label: 'Consulta' },
];

const ITENS_NAV_ADMIN = [
  { href: '/usuarios', label: 'Usuários' },
  { href: '/configuracoes', label: 'Configurações' },
];

export function AppShell({ usuario, children }: { usuario: Usuario; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    setSaindo(true);
    await fetch('/api/sessao/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="shell">
      <header className="header-bar">
        <div className="brand">
          <Link
            href="/"
            aria-label="Yard Flow — Voltar ao início"
            style={{ color: 'var(--text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
          >
            <YardFlowLogoHorizontal height={28} style={{ width: 'auto', display: 'block' }} />
          </Link>
          <span className="badge badge-info mono">{usuario.perfil}</span>
        </div>

        <nav className="nav-links" aria-label="Navegação principal">
          {(usuario.perfil === 'ADMIN' ? [...ITENS_NAV, ...ITENS_NAV_ADMIN] : ITENS_NAV).map((item) => {
            const ativo =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={ativo ? 'page' : undefined}
                className={ativo ? 'nav-link nav-link-ativo' : 'nav-link'}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <ThemeToggle />
          <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{usuario.nome}</span>
          <button type="button" className="btn-secondary" onClick={sair} disabled={saindo}>
            {saindo ? 'Saindo...' : 'Sair'}
          </button>
        </div>
      </header>

      <main>{children}</main>

      <footer
        style={{
          marginTop: '32px',
          paddingTop: '16px',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          YARD FLOW · Canal de suporte e feedback
        </span>
        <CanalSuporteFeedback perfil={usuario.perfil} />
      </footer>
    </div>
  );
}
