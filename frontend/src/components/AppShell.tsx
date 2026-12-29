'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CanalSuporteFeedback } from '@/components/CanalSuporteFeedback';
import { ThemeToggle } from '@/components/ThemeToggle';
import { YardFlowLogoHorizontal } from '@/components/YardFlowMarca';
import { encerrarSessao } from '@/lib/api-navegador';
import type { Usuario } from '@/lib/tipos';

const ITENS_NAV = [
  { href: '/', label: 'Início' },
  { href: '/dashboard', label: 'Painel' },
  { href: '/cacambas', label: 'Caçambas' },
  { href: '/movimentacoes', label: 'Movimentações' },
  { href: '/programacoes', label: 'Programações' },
  { href: '/consulta', label: 'Consulta' },
];

const ITEM_PERFIL = { href: '/perfil', label: 'Meu perfil' };

const ITEM_AUDITORIA = { href: '/auditoria', label: 'Auditoria' };

const ITENS_MENU_ADMIN = [
  { href: '/cadastros', label: 'Cadastros' },
  { href: '/usuarios', label: 'Usuários' },
  ITEM_AUDITORIA,
  { href: '/configuracoes', label: 'Configurações' },
];

export function AppShell({
  usuario,
  rotuloPerfil,
  children,
}: {
  usuario: Usuario;
  rotuloPerfil?: string;
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  const [saindo, setSaindo] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const containerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuAberto) return;

    function aoClicarFora(evento: MouseEvent) {
      if (containerMenuRef.current && !containerMenuRef.current.contains(evento.target as Node)) {
        setMenuAberto(false);
      }
    }

    function aoPressionarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        setMenuAberto(false);
      }
    }

    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoPressionarTecla);
    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoPressionarTecla);
    };
  }, [menuAberto]);

  async function sair() {
    setMenuAberto(false);
    setSaindo(true);
    await encerrarSessao();
  }

  // o menu da conta do AUDITOR só tem Meu perfil e Sair
  const itensNav = usuario.perfil === 'AUDITOR' ? [...ITENS_NAV, ITEM_AUDITORIA] : ITENS_NAV;
  const itensMenu = usuario.perfil === 'ADMIN' ? [ITEM_PERFIL, ...ITENS_MENU_ADMIN] : [ITEM_PERFIL];
  const rotaDoMenuAtiva = itensMenu.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  return (
    <div className="shell">
      <a href="#conteudo" className="pular-conteudo">
        Ir para o conteúdo
      </a>
      <header className="header-bar">
        <div className="brand">
          <Link
            href="/"
            aria-label="Yard Flow, voltar ao início"
            style={{ color: 'var(--text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
          >
            <YardFlowLogoHorizontal height={28} style={{ width: 'auto', display: 'block' }} />
          </Link>
          <span className="badge badge-info mono">{rotuloPerfil ?? usuario.perfil}</span>
        </div>

        <nav className="nav-links" aria-label="Navegação principal">
          {itensNav.map((item) => {
            const ativo =
              item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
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

        <div className="header-acoes-conta" ref={containerMenuRef}>
          <ThemeToggle compacto />
          <button
            type="button"
            className={rotaDoMenuAtiva || menuAberto ? 'btn-menu-conta btn-menu-conta-ativo' : 'btn-menu-conta'}
            aria-label="Menu da conta"
            aria-expanded={menuAberto}
            aria-controls="menu-conta-painel"
            onClick={() => setMenuAberto((atual) => !atual)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="18" x2="20" y2="18" />
            </svg>
          </button>

          <div
            id="menu-conta-painel"
            className="conta-menu"
            role="group"
            aria-label="Opções da conta"
            hidden={!menuAberto}
          >
            <div className="conta-menu-usuario">{usuario.nome}</div>
            {itensMenu.map((item) => {
              const ativo = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={ativo ? 'page' : undefined}
                  className={ativo ? 'conta-menu-item conta-menu-item-ativo' : 'conta-menu-item'}
                  onClick={() => setMenuAberto(false)}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="conta-menu-sep" role="separator" />
            <button type="button" className="conta-menu-item conta-menu-sair" onClick={sair} disabled={saindo}>
              {saindo ? 'Saindo...' : 'Sair'}
            </button>
          </div>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1}>
        {children}
      </main>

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
          YARD FLOW
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Canal de suporte e feedback
          </span>
          <CanalSuporteFeedback perfil={usuario.perfil} />
        </div>
      </footer>
    </div>
  );
}
