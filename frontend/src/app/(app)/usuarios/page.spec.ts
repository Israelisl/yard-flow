import { afterEach, expect, it, vi } from 'vitest';
import { montar, simularApi } from '@/test-utils/montar';
import UsuariosPage from './page';

afterEach(() => vi.unstubAllGlobals());

it('mostra o rótulo da empresa ao lado do perfil, na lista e na escolha', async () => {
  const api = simularApi({
    'GET /usuarios': [{ id: 2, nome: 'Pessoa', email: 'p@demo.local', perfil: 'CONTROLE', ativo: true }],
    'GET /configuracoes': { rotulosPerfis: { CONTROLE: 'Balança', LOGISTICA: 'Logistica' } },
  });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(UsuariosPage);
  await tela.assentar();
  expect(tela.html()).toMatch(/badge[^>]*>Balança \(CONTROLE\)</);
  expect(tela.html()).toMatch(/<option value="CONTROLE">Balança \(CONTROLE\)/);
  // sem rótulo próprio, só o código
  expect(tela.html()).toMatch(/<option value="AUDITOR">AUDITOR</);
});
