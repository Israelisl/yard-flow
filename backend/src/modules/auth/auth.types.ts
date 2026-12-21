import type { Request } from 'express';

export type PerfilUsuario = 'ADMIN' | 'CONTROLE' | 'LOGISTICA' | 'AUDITOR';

/** O que vai dentro do token. `sv` = impressão da senha (invalida o token se a senha mudar). */
export interface JwtPayload {
  sub: number;
  tenantId: string;
  perfil: PerfilUsuario;
  sv: string;
  iat?: number;
  exp?: number;
}

/** O que os controllers recebem em @CurrentUser(). */
export interface UsuarioAutenticado {
  id: number;
  tenantId: string;
  sessaoId: string;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  trocaSenhaObrigatoria: boolean;
  mfaAtivo: boolean;
  mfaPendente: boolean;
  reautenticadoEm: Date | null;
}

export type RequisicaoAutenticada = Request & { user: UsuarioAutenticado };
