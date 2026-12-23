import { afterEach, expect, it, vi } from 'vitest';
import { montar } from '@/test-utils/montar';
import { Janela } from './Janela';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['com formulário', {}, 0],
  ['de confirmação', { fecharAoClicarFora: true }, 1],
])('clique fora da janela %s', (_nome, props, fechamentos) => {
  const aoFechar = vi.fn();
  const janela = montar(Janela, { rotulo: 'Teste', aoFechar, children: null, ...props }).achar(
    (el) => el.type === 'dialog',
  );
  const fundo = {};
  (janela.props.onClick as (e: unknown) => void)({ target: fundo, currentTarget: fundo });
  expect(aoFechar).toHaveBeenCalledTimes(fechamentos);
  // Esc continua valendo nas duas
  (janela.props.onCancel as (e: unknown) => void)({ preventDefault() {} });
  expect(aoFechar).toHaveBeenCalledTimes(fechamentos + 1);
});
