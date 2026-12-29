import { erroNegocio } from '../../common/cadastro/erro-negocio';
import type { Violacao } from './regras/tipos';

export const excecaoDaViolacao = (v: Violacao) => erroNegocio(v.tipo === 'ESTADO' ? 409 : 422, v.codigo, v.mensagem);

export const naoEncontrado = (codigo: string, mensagem: string) => erroNegocio(404, codigo, mensagem);

export const referenciaInvalida = (codigo: string, mensagem: string) => erroNegocio(422, codigo, mensagem);
