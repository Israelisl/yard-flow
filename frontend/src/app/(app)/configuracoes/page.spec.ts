import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GlobalError from '@/app/error';
import { montar, simularApi } from '@/test-utils/montar';
import ConfiguracoesPage from './page';

const configuracoes = {
  rotulosPerfis: { ADMIN: 'Administrador', CONTROLE: 'Controle', LOGISTICA: 'Logística', AUDITOR: 'Auditor' },
  auditorVerMotoristaReal: false,
  painelPatioInternoAtivo: true,
  toleranciaPesoPercent: 4,
  diasCacambaParada: 15,
  comparacaoPesoAtiva: true,
};

async function abrir(rotas: Record<string, unknown> = {}) {
  const api = simularApi({
    'GET /api/sessao/me': { usuario: { id: 1, nome: 'Admin Demo', perfil: 'ADMIN' } },
    'GET /configuracoes': configuracoes,
    'POST /auth/reautenticar': {},
    'PATCH /configuracoes': configuracoes,
    ...rotas,
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(ConfiguracoesPage);
  await tela.assentar();
  return { tela, envios: api.envios };
}

afterEach(() => vi.unstubAllGlobals());

describe('comparação de peso', () => {
  it('desliga e mantém o resto da tela, já que a API devolve só dois campos', async () => {
    const { tela } = await abrir({
      'PATCH /configuracoes/comparacao-peso': { comparacaoPesoAtiva: false, atualizadoEm: '2026-12-22T12:00:00Z' },
    });
    await tela.digitar('senhaReauth', 'senha-de-teste');
    await tela.digitar('motivoPeso', 'Balança em manutenção');
    await tela.enviar('motivoPeso');
    expect(tela.html()).toContain('DESATIVADA');
    expect(tela.porId('rotulo-ADMIN').props.value).toBe('Administrador');
  });

  it('a tela de erro não afirma que nada foi gravado', () => {
    const html = renderToStaticMarkup(createElement(GlobalError, { error: new Error('x'), reset: () => undefined }));
    expect(html).toContain('Confira se a última ação foi registrada antes de repetir.');
    expect(html).not.toContain('Nenhuma operação');
  });
});
