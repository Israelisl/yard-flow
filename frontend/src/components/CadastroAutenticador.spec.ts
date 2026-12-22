import { afterEach, describe, expect, it, vi } from 'vitest';
import { montar, simularApi } from '@/test-utils/montar';
import { BotaoCopiar } from './BotaoCopiar';
import { CadastroAutenticador } from './CadastroAutenticador';

afterEach(() => vi.unstubAllGlobals());

describe('copiar', () => {
  it.each([
    ['copiou', { writeText: vi.fn().mockResolvedValue(undefined) }, 'Copiado.'],
    ['foi recusado', { writeText: vi.fn().mockRejectedValue(new Error('negado')) }, 'Não foi possível copiar'],
    ['não existe (HTTP)', undefined, 'Não foi possível copiar'],
  ])('avisa quando %s', async (_nome, clipboard, aviso) => {
    vi.stubGlobal('navigator', { clipboard });
    const tela = montar(BotaoCopiar, { texto: 'abc', rotulo: 'Copiar códigos' });
    expect(tela.html()).not.toContain(aviso);
    await tela.clicar('Copiar códigos');
    expect(tela.html()).toContain(aviso);
  });
});

it('só segue depois de confirmar que guardou os códigos', async () => {
  vi.stubGlobal('fetch', simularApi({ 'POST /auth/mfa/confirmar': { codigosRecuperacao: ['AAAA-1111'] } }).fetchFalso);
  const aoConcluir = vi.fn();
  const tela = montar(CadastroAutenticador, {
    segredo: 'ABC',
    titulo: 'Configurar',
    nivelTitulo: 'h1' as const,
    rotuloConfirmar: 'Confirmar',
    rotuloConcluir: 'Ir para o painel',
    aoConcluir,
  });
  await tela.digitar('codigoConfirmar', '123456');
  await tela.enviar('codigoConfirmar');
  const seguir = () => tela.achar((el) => el.type === 'button' && el.props.children === 'Ir para o painel');
  expect(seguir().props.disabled).toBe(true);
  await tela.marcar(tela.porId('codigosGuardados'), true);
  expect(seguir().props.disabled).toBe(false);
});
