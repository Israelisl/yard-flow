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

describe('parâmetros sensíveis', () => {
  it('pede a senha quando a API exige e repete o salvamento', async () => {
    let confirmada = false;
    const { tela, envios } = await abrir({
      'POST /auth/reautenticar': () => {
        confirmada = true;
        return Response.json({});
      },
      'PATCH /configuracoes': () =>
        confirmada
          ? Response.json({ ...configuracoes, toleranciaPesoPercent: 6 })
          : Response.json({ codigo: 'REAUTENTICACAO_OBRIGATORIA', message: 'Confirme sua senha.' }, { status: 403 }),
    });
    await tela.digitar('tolerancia', '6');
    await tela.enviar('tolerancia');
    await tela.digitar('cfgSenha', 'senha-de-teste');
    await tela.enviar('cfgSenha');
    expect(envios.map((e) => e.rota)).toEqual([
      'PATCH /configuracoes',
      'POST /auth/reautenticar',
      'PATCH /configuracoes',
    ]);
    expect(envios[2].corpo).toMatchObject({ toleranciaPesoPercent: 6 });
    expect(tela.elementos().some((el) => el.props.id === 'cfgSenha')).toBe(false);
    expect(tela.html()).toContain('Configurações atualizadas');
  });

  it('com senha errada, mantém a janela aberta e não salva', async () => {
    const { tela, envios } = await abrir({
      'POST /auth/reautenticar': () => Response.json({ message: 'Senha incorreta.' }, { status: 403 }),
      'PATCH /configuracoes': () => Response.json({ codigo: 'REAUTENTICACAO_OBRIGATORIA' }, { status: 403 }),
    });
    await tela.enviar('tolerancia');
    await tela.digitar('cfgSenha', 'errada');
    await tela.enviar('cfgSenha');
    expect(envios).toHaveLength(2);
    expect(tela.porId('cfgSenha').props.value).toBe('errada');
    expect(tela.html()).toContain('Senha incorreta.');
  });
});

describe('campos numéricos', () => {
  it.each([
    ['tolerancia', 'toleranciaPesoPercent', '4.25', 4.25],
    ['diasParada', 'diasCacambaParada', '20', 20],
  ])('%s: apagar deixa vazio e obrigatório, sem virar 0', async (id, chave, texto, valor) => {
    const { tela, envios } = await abrir();
    await tela.digitar(id, '');
    expect(tela.porId(id).props).toMatchObject({ value: '', required: true });
    await tela.digitar(id, texto);
    await tela.enviar(id);
    expect(envios[0].corpo).toMatchObject({ [chave]: valor });
  });

  it('a tolerância aceita duas casas', async () => {
    const { tela } = await abrir();
    expect(tela.porId('tolerancia').props.step).toBe('0.01');
  });
});

it('quem não é ADMIN vê o aviso de acesso restrito, sem formulário', async () => {
  const { tela } = await abrir({ 'GET /api/sessao/me': { usuario: { id: 2, nome: 'Auditor', perfil: 'AUDITOR' } } });
  expect(tela.html()).toContain('Acesso restrito a administradores da empresa.');
  expect(tela.html()).not.toContain('<form');
});
