const STATUS_CARGA = new Set(['VAZIA', 'EM_ENCHIMENTO', 'CHEIA_P_VENDA', 'COLETADA']);

export function situacaoInicial(params: Pick<URLSearchParams, 'get'>): string {
  if (params.get('bloqueada') === 'true') return 'BLOQUEADA';
  if (params.get('nfPendente') === 'true') return 'NF_PENDENTE';
  const statusCarga = params.get('statusCarga') ?? '';
  return STATUS_CARGA.has(statusCarga) ? statusCarga : '';
}

// a lista e a exportação usam a mesma query para a planilha sair igual à tela
export function montarQueryCacambas(filtro: { situacao: string; onde: string; busca: string }): string {
  const params = new URLSearchParams();
  if (filtro.situacao === 'BLOQUEADA') params.set('bloqueada', 'true');
  else if (filtro.situacao === 'NF_PENDENTE') params.set('nfPendente', 'true');
  else if (filtro.situacao) params.set('statusCarga', filtro.situacao);
  if (filtro.onde) params.set('onde', filtro.onde);
  if (filtro.busca) params.set('busca', filtro.busca);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
