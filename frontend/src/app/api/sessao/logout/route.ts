import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  extrairIpCliente,
  nomeCookieSessao,
  opcoesCookieSessao,
} from '@/lib/api-client';
import { validarCsrfMutacao } from '@/lib/csrf';

export async function POST(req: NextRequest) {
  const csrf = validarCsrfMutacao(req);
  if (!csrf.ok) {
    return NextResponse.json(
      { message: 'Origem da requisição não permitida.' },
      { status: 403, headers: CABECALHOS_PRIVADOS },
    );
  }

  const nomeCookie = nomeCookieSessao();
  const token = (await cookies()).get(nomeCookie)?.value;
  let revogada = true;
  if (token) {
    const res = await chamarApiServidor('/auth/logout', {
      metodo: 'POST',
      token,
      ipCliente: extrairIpCliente(req.headers),
    });
    // 401: a sessão já não valia
    revogada = res.ok || res.status === 401;
  }

  const resposta = NextResponse.json({ ok: true, revogada }, { status: 200, headers: CABECALHOS_PRIVADOS });
  resposta.cookies.set(nomeCookie, '', { ...opcoesCookieSessao(), maxAge: 0 });
  return resposta;
}
