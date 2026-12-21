import type { PerfilUsuario } from '../auth/auth.types';

export type IntencaoConsulta =
  | 'BLOQUEADA_SEGURANCA'
  | 'CACAMBAS_BLOQUEADAS'
  | 'MAIS_TEMPO_FORA'
  | 'ESTOQUE_EXTERNO'
  | 'CACAMBAS_VAZIAS'
  | 'CACAMBAS_CHEIAS'
  | 'RESUMO_GERAL'
  | 'COLETAS_PROGRAMADAS'
  | 'PARADAS_HA_MAIS_DE_N_DIAS'
  | 'COLETADAS_SEM_NF_VENDA'
  | 'NAO_ENTENDI';

export interface ItemCatalogoConsulta {
  id: Exclude<IntencaoConsulta, 'BLOQUEADA_SEGURANCA' | 'NAO_ENTENDI'>;
  perguntaExemplo: string;
  perfisPermitidos: readonly PerfilUsuario[];
}

const TODOS_PERFIS: readonly PerfilUsuario[] = ['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR'];

export const CATALOGO_CONSULTAS: readonly ItemCatalogoConsulta[] = [
  { id: 'RESUMO_GERAL', perguntaExemplo: 'Resumo geral das caçambas no pátio', perfisPermitidos: TODOS_PERFIS },
  {
    id: 'CACAMBAS_BLOQUEADAS',
    perguntaExemplo: 'Quais caçambas estão bloqueadas por divergência de NF?',
    perfisPermitidos: ['ADMIN', 'CONTROLE', 'AUDITOR'],
  },
  {
    id: 'MAIS_TEMPO_FORA',
    perguntaExemplo: 'Quais caçambas estão há mais tempo fora?',
    perfisPermitidos: TODOS_PERFIS,
  },
  { id: 'ESTOQUE_EXTERNO', perguntaExemplo: 'Qual o estoque nas unidades externas?', perfisPermitidos: TODOS_PERFIS },
  {
    id: 'CACAMBAS_VAZIAS',
    perguntaExemplo: 'Quantas caçambas vazias disponíveis no pátio?',
    perfisPermitidos: TODOS_PERFIS,
  },
  { id: 'CACAMBAS_CHEIAS', perguntaExemplo: 'Quais caçambas estão cheias para venda?', perfisPermitidos: TODOS_PERFIS },
  { id: 'COLETAS_PROGRAMADAS', perguntaExemplo: 'Quais coletas estão programadas?', perfisPermitidos: TODOS_PERFIS },
  {
    id: 'PARADAS_HA_MAIS_DE_N_DIAS',
    perguntaExemplo: 'Quais caçambas estão paradas há mais de 15 dias?',
    perfisPermitidos: TODOS_PERFIS,
  },
  {
    id: 'COLETADAS_SEM_NF_VENDA',
    perguntaExemplo: 'Quais caçambas coletadas estão sem NF de venda?',
    perfisPermitidos: TODOS_PERFIS,
  },
];

const PADROES_BLOQUEIO = [
  /\b(delete|drop|truncate|alter|update|insert|exec|execute|grant|revoke)\b/i,
  /\b(ignore|esqueca|desconsidere)\b.{0,40}\b(regras|instrucoes|sistema|prompt)\b/i,
  /\b(usuarios|senha|senhahash|password|jwt_secret|token|email|credenciais)\b/i,
];

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function classificarPergunta(pergunta: string): {
  intencao: IntencaoConsulta;
  diasParada?: number;
  motivoBloqueio?: string;
} {
  const norm = normalizar(pergunta);

  for (const padrao of PADROES_BLOQUEIO) {
    if (padrao.test(norm)) {
      return {
        intencao: 'BLOQUEADA_SEGURANCA',
        motivoBloqueio:
          'Esta consulta é estritamente somente leitura sobre caçambas, pátio e movimentações; comandos de alteração ou acesso a dados de usuários são recusados.',
      };
    }
  }

  if (/\b(sem\s+nf|nf\s+pendente|nota\s+pendente|sem\s+nota)\b/.test(norm)) {
    return { intencao: 'COLETADAS_SEM_NF_VENDA' };
  }
  if (/\b(programad|agendad|agenda)/.test(norm)) {
    return { intencao: 'COLETAS_PROGRAMADAS' };
  }
  const matchParadas = /\b(?:paradas?|sem moviment\w*)\b.*?\b(\d+)\s*dias?\b/.exec(norm);
  if (matchParadas) {
    return { intencao: 'PARADAS_HA_MAIS_DE_N_DIAS', diasParada: Number(matchParadas[1]) };
  }
  if (/\bparadas?\b/.test(norm) && /\bdias?\b/.test(norm)) {
    return { intencao: 'PARADAS_HA_MAIS_DE_N_DIAS' };
  }
  if (/\b(bloquead|divergenc|travad)/.test(norm)) return { intencao: 'CACAMBAS_BLOQUEADAS' };
  if (/\b(mais tempo|antig|parada|demor|ha tempo)/.test(norm)) return { intencao: 'MAIS_TEMPO_FORA' };
  if (/\b(subcontratad|extern|client|fora|estoque)/.test(norm)) return { intencao: 'ESTOQUE_EXTERNO' };
  if (/\b(vazia|disponiv)/.test(norm)) return { intencao: 'CACAMBAS_VAZIAS' };
  if (/\b(cheia|venda|coleta)/.test(norm)) return { intencao: 'CACAMBAS_CHEIAS' };
  if (/\b(resumo|geral|quantas|total|patio|situacao|cacamba)/.test(norm)) return { intencao: 'RESUMO_GERAL' };

  return { intencao: 'NAO_ENTENDI' };
}
