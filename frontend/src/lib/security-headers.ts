export interface CabecalhoHttp {
  key: string;
  value: string;
}

/** Sem nonce, a CSP de produção não libera nenhum script inline: serve à API e aos arquivos estáticos. */
export function montarCsp(producao: boolean, nonce?: string): string {
  let scriptSrc = "script-src 'self'";
  // em dev o Fast Refresh do Next.js exige eval, e um nonce anularia o unsafe-inline
  if (!producao) scriptSrc += " 'unsafe-inline' 'unsafe-eval'";
  else if (nonce) scriptSrc += ` 'nonce-${nonce}' 'strict-dynamic'`;

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    scriptSrc,
    "connect-src 'self'",
  ].join('; ');
}

export function montarCabecalhosSeguranca(producao: boolean): CabecalhoHttp[] {
  return [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ...(producao ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
  ];
}
