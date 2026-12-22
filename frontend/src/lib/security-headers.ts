export interface CabecalhoHttp {
  key: string;
  value: string;
}

export function montarCsp(producao: boolean): string {
  // Em produção não permitimos unsafe-eval; em dev o Fast Refresh do Next.js exige eval.
  const scriptSrc = producao ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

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
    { key: 'Content-Security-Policy', value: montarCsp(producao) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ...(producao ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
  ];
}
