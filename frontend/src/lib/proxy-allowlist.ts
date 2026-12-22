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
  for (const s of segmentos) {
    if (!s || s === '.' || s === '..' || s.includes('/') || s.includes('\\') || s.includes('%')) {
      return null;
    }
  }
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
