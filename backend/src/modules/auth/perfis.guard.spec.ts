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

  it('recusa LOGISTICA e AUDITOR em correção de NF e estorno, liberando ADMIN e CONTROLE', () => {
    const rotasRestritas: Array<keyof MovimentacoesController> = ['correcaoNf', 'estornar'];

    for (const nome of rotasRestritas) {
      const handler = obterHandler(nome);
      expect(Reflect.getMetadata(PERFIS_KEY, handler)).toEqual(['ADMIN', 'CONTROLE']);
      expect(() => guard.canActivate(contextoFalso('LOGISTICA', handler, MovimentacoesController))).toThrow(
        ForbiddenException,
      );
      expect(() => guard.canActivate(contextoFalso('AUDITOR', handler, MovimentacoesController))).toThrow(
        ForbiddenException,
      );
      expect(guard.canActivate(contextoFalso('CONTROLE', handler, MovimentacoesController))).toBe(true);
      expect(guard.canActivate(contextoFalso('ADMIN', handler, MovimentacoesController))).toBe(true);
    }
  });

  it('permite LOGISTICA nas movimentações do dia e NF pendente, mas recusa AUDITOR', () => {
    for (const nome of [
      'saidaVazia',
      'retornoCheia',
      'vendaColeta',
      'retornoCompradora',
      'preencherNfVenda',
    ] as const) {
      const handler = obterHandler(nome);
      expect(guard.canActivate(contextoFalso('LOGISTICA', handler, MovimentacoesController))).toBe(true);
      expect(() => guard.canActivate(contextoFalso('AUDITOR', handler, MovimentacoesController))).toThrow(
        ForbiddenException,
      );
    }
  });
});
