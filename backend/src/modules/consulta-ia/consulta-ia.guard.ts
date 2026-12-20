export type IntencaoConsulta =
  | 'BLOQUEADA_SEGURANCA'
  | 'CACAMBAS_BLOQUEADAS'
  | 'MAIS_TEMPO_FORA'
  | 'ESTOQUE_EXTERNO'
  | 'CACAMBAS_VAZIAS'
  | 'CACAMBAS_CHEIAS'
  | 'RESUMO_GERAL';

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

  if (/\b(bloquead|divergenc|travad)/.test(norm)) return { intencao: 'CACAMBAS_BLOQUEADAS' };
  if (/\b(mais tempo|antig|parada|demor|ha tempo)/.test(norm)) return { intencao: 'MAIS_TEMPO_FORA' };
  if (/\b(subcontratad|extern|client|fora|estoque)/.test(norm)) return { intencao: 'ESTOQUE_EXTERNO' };
  if (/\b(vazia|disponiv)/.test(norm)) return { intencao: 'CACAMBAS_VAZIAS' };
  if (/\b(cheia|venda|coleta)/.test(norm)) return { intencao: 'CACAMBAS_CHEIAS' };

  return { intencao: 'RESUMO_GERAL' };
}
