import type { Request } from 'express';

export type PerfilUsuario = 'ADMIN' | 'CONTROLE' | 'LOGISTICA' | 'AUDITOR';

/** O que os controllers recebem em @CurrentUser(). */
export interface UsuarioAutenticado {
  id: number;
  tenantId: string;
  empresa: string;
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
