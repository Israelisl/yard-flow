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
  if (!retorno) return '/dashboard';
  // Impede Open Redirect: só aceita caminho interno começando com "/" e sem "//" nem protocolo.
  if (!retorno.startsWith('/') || retorno.startsWith('//') || retorno.includes('\\')) {
    return '/dashboard';
  }
  return retorno;
}
