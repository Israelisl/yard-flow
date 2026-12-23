import { afterEach, expect, it, vi } from 'vitest';
import { hojeEmSaoPaulo } from '@/lib/erros-api';
import { montar, simularApi } from '@/test-utils/montar';
import ProgramacoesPage from './page';

afterEach(() => vi.unstubAllGlobals());

it('não deixa escolher data de coleta anterior a hoje', async () => {
  const api = simularApi({ 'GET /api/sessao/me': { usuario: { id: 1, nome: 'Admin Demo', perfil: 'ADMIN' } } });
  vi.stubGlobal('fetch', api.fetchFalso);
  const tela = montar(ProgramacoesPage);
  await tela.assentar();
  expect(tela.porId('prog-data').props.min).toBe(hojeEmSaoPaulo());
});
