import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { montar, simularApi } from '@/test-utils/montar';
import { PrimeiroAcessoFluxo } from './PrimeiroAcessoFluxo';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllGlobals());

describe('PrimeiroAcessoFluxo', () => {
  it('sair recarrega a página inteira', async () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    vi.stubGlobal('fetch', simularApi({ 'POST /api/sessao/logout': { ok: true, revogada: true } }).fetchFalso);
    const tela = montar(PrimeiroAcessoFluxo, {
      usuarioInicial: { id: 1, nome: 'Pessoa', email: 'p@demo.local', perfil: 'ADMIN', trocaSenhaObrigatoria: true },
    });
    await tela.clicar('Sair');
    expect(assign).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('exibe formulário de troca obrigatória de senha quando trocaSenhaObrigatoria=true', () => {
    const html = renderToStaticMarkup(
      createElement(PrimeiroAcessoFluxo, {
        usuarioInicial: {
          id: 1,
          nome: 'Admin Demo',
          email: 'admin@demo.local',
          perfil: 'ADMIN',
          trocaSenhaObrigatoria: true,
          mfaAtivo: false,
          mfaPendente: true,
        },
      }),
    );
    expect(html).toContain('Definir nova senha');
    expect(html).toContain('Senha temporária atual');
    // os três campos começam ocultos e cada um tem o seu botão de mostrar
    expect(html.match(/type="password"/g)).toHaveLength(3);
    expect(html.match(/aria-label="Mostrar [^"]*senha[^"]*" aria-pressed="false"/g)).toHaveLength(3);
  });

  it('exibe configuração de MFA quando senha já foi trocada e mfaAtivo=false', () => {
    const html = renderToStaticMarkup(
      createElement(PrimeiroAcessoFluxo, {
        usuarioInicial: {
          id: 1,
          nome: 'Admin Demo',
          email: 'admin@demo.local',
          perfil: 'ADMIN',
          trocaSenhaObrigatoria: false,
          mfaAtivo: false,
          mfaPendente: true,
        },
      }),
    );
    expect(html).toContain('Configurar verificação em duas etapas');
    expect(html).toContain('Gerar chave do autenticador');
  });

  it('exibe verificação TOTP/recuperação quando mfaAtivo=true e mfaPendente=true', () => {
    const html = renderToStaticMarkup(
      createElement(PrimeiroAcessoFluxo, {
        usuarioInicial: {
          id: 1,
          nome: 'Admin Demo',
          email: 'admin@demo.local',
          perfil: 'ADMIN',
          trocaSenhaObrigatoria: false,
          mfaAtivo: true,
          mfaPendente: true,
        },
      }),
    );
    expect(html).toContain('Código de 6 dígitos do autenticador');
    expect(html).toContain('Usar código de recuperação');
  });
});
