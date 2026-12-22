export interface Entidade {
  nome: string;
  feminino: boolean;
  codigo: string;
}

export const TRANSPORTADORA: Entidade = { nome: 'transportadora', feminino: true, codigo: 'TRANSPORTADORA' };
export const COMPRADORA: Entidade = { nome: 'compradora', feminino: true, codigo: 'COMPRADORA' };
export const MATERIAL: Entidade = { nome: 'material', feminino: false, codigo: 'MATERIAL' };
export const SUBCONTRATADA: Entidade = { nome: 'subcontratada', feminino: true, codigo: 'SUBCONTRATADA' };
export const UNIDADE_EXTERNA: Entidade = { nome: 'unidade externa', feminino: true, codigo: 'UNIDADE_EXTERNA' };
export const LOCAL: Entidade = { nome: 'local', feminino: false, codigo: 'LOCAL' };
export const CACAMBA: Entidade = { nome: 'caçamba', feminino: true, codigo: 'CACAMBA' };
