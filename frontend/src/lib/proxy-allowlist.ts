const PREFIXOS_PERMITIDOS = [
  'auth/mfa',
  'auth/reautenticar',
  'auditoria',
  'dashboard/resumo',
  'dashboard/subcontratadas',
  'dashboard/paradas',
  'dashboard/pendencias-operacionais',
  'configuracoes',
  'usuarios',
  'suporte',
  'cacambas',
  'movimentacoes',
  'programacoes',
  'relatorios',
  'consulta-ia',
  'locais',
  'materiais',
  'subcontratadas',
  'compradoras',
  'transportadoras',
] as const;

export function validarCaminhoProxy(segmentos: string[]): string | null {
  if (!segmentos.length) return null;
  // só o que as rotas da API usam: o fetch apaga tabulação e quebra de linha, e ".\t." viraria ".."
  if (segmentos.some((s) => !/^[\w.-]+$/.test(s) || s === '.' || s === '..')) return null;
  const caminho = segmentos.join('/');
  const permitido = PREFIXOS_PERMITIDOS.some((p) => caminho === p || caminho.startsWith(`${p}/`));
  return permitido ? `/${caminho}` : null;
}

export function sanitizarRetornoLogin(retorno: string | null | undefined): string {
  if (!retorno?.startsWith('/')) return '/dashboard';
  // resolve como o navegador faria (ele ignora tabulação e quebra de linha) e só aceita destino interno
  const base = 'http://interno.invalid';
  try {
    const url = new URL(retorno, base);
    const caminho = url.pathname + url.search;
    return url.origin === base && !caminho.startsWith('//') ? caminho : '/dashboard';
  } catch {
    return '/dashboard';
  }
}
