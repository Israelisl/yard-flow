import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { PERFIS_KEY } from '../../common/decorators/perfis.decorator';
import { MovimentacoesController } from '../movimentacoes/movimentacoes.controller';
import type { PerfilUsuario } from './auth.types';
import { PerfisGuard } from './perfis.guard';

function contextoFalso(perfil: PerfilUsuario | undefined, handler: (...args: never[]) => unknown, classe: object) {
  return {
    getHandler: () => handler,
    getClass: () => classe,
    switchToHttp: () => ({
      getRequest: () => ({
        user: perfil ? { id: 1, nome: 'Operador', email: 'op@exemplo.com', perfil } : undefined,
      }),
    }),
  } as unknown as ExecutionContext;
}

function obterHandler(nome: keyof MovimentacoesController): (...args: never[]) => unknown {
  const desc = Object.getOwnPropertyDescriptor(MovimentacoesController.prototype, nome);
  return desc?.value as (...args: never[]) => unknown;
}

describe('PerfisGuard', () => {
  const reflector = new Reflector();
  const guard = new PerfisGuard(reflector);

  it('permite rotas públicas sem usuário', () => {
    const publico = () => undefined;
    Reflect.defineMetadata('isPublic', true, publico);
    expect(guard.canActivate(contextoFalso(undefined, publico, class {}))).toBe(true);
  });

  it('recusa com 403 quando não há usuário autenticado em rota protegida', () => {
    const rota = () => undefined;
    expect(() => guard.canActivate(contextoFalso(undefined, rota, class {}))).toThrow(ForbiddenException);
  });

  it('recusa perfil CAMPO nas rotas de balança/NF e libera ADMIN e BALANCA', () => {
    const rotasRestritas: Array<keyof MovimentacoesController> = ['retornoCheia', 'correcaoNf', 'vendaColeta'];

    for (const nome of rotasRestritas) {
      const handler = obterHandler(nome);
      expect(Reflect.getMetadata(PERFIS_KEY, handler)).toEqual(['ADMIN', 'BALANCA']);
      expect(() => guard.canActivate(contextoFalso('CAMPO', handler, MovimentacoesController))).toThrow(
        ForbiddenException,
      );
      expect(guard.canActivate(contextoFalso('BALANCA', handler, MovimentacoesController))).toBe(true);
      expect(guard.canActivate(contextoFalso('ADMIN', handler, MovimentacoesController))).toBe(true);
    }
  });

  it('permite CAMPO em saída vazia e retorno da compradora', () => {
    for (const nome of ['saidaVazia', 'retornoCompradora'] as const) {
      const handler = obterHandler(nome);
      expect(guard.canActivate(contextoFalso('CAMPO', handler, MovimentacoesController))).toBe(true);
    }
  });
});
