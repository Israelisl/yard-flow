import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { montarCsp } from './lib/security-headers';

export function proxy(request: NextRequest) {
  const csp = montarCsp(process.env.NODE_ENV === 'production', randomBytes(16).toString('base64'));
  // o Next.js lê o nonce da CSP do pedido e o põe nos scripts que ele mesmo gera
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const resposta = NextResponse.next({ request: { headers } });
  resposta.headers.set('Content-Security-Policy', csp);
  return resposta;
}

export const config = {
  // o que fica de fora recebe a CSP fixa do next.config.ts: mudar a lista aqui exige mudar lá
  matcher: ['/((?!(?:api|_next/static|brand|images|icones)(?:/|$)|icon\\.svg$|manifest\\.webmanifest$).*)'],
};
