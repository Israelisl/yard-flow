import { FUSO_OPERACAO } from '../../../common/fuso';
import type { funcaoLocalEnum, perfilUsoEnum, statusCargaEnum, tipoRecipienteEnum } from '../../../db/schema';

export type StatusCarga = (typeof statusCargaEnum.enumValues)[number];
export type PerfilUso = (typeof perfilUsoEnum.enumValues)[number];
export type TipoRecipiente = (typeof tipoRecipienteEnum.enumValues)[number];
export type FuncaoLocal = (typeof funcaoLocalEnum.enumValues)[number];

export const ROTULO_FUNCAO: Record<FuncaoLocal, string> = {
  VAZIAS_GIRO: 'de vazias',
  FIXAS: 'de fixas',
  CHEIAS_VENDA: 'de cheias',
  MISTO: 'misto',
  FORA_OPERACAO: 'fora de operação',
};

export const ROTULO_STATUS: Record<StatusCarga, string> = {
  VAZIA: 'vazia',
  EM_ENCHIMENTO: 'em enchimento',
  CHEIA_P_VENDA: 'cheia para venda',
  COLETADA: 'coletada',
};

export const ehPoli = (tipo: TipoRecipiente) => tipo.startsWith('POLI');

export interface Violacao {
  codigo: string;
  tipo: 'ESTADO' | 'REGRA';
  mensagem: string;
}

export const estado = (codigo: string, mensagem: string): Violacao => ({ codigo, tipo: 'ESTADO', mensagem });
export const regra = (codigo: string, mensagem: string): Violacao => ({ codigo, tipo: 'REGRA', mensagem });

export const formatarDataHora = (data: Date) =>
  new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_OPERACAO,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(data);
