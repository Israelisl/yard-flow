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
    return NextResponse.json({ message: 'Origem da requisição não permitida.' }, { status: 403, headers: CABECALHOS_PRIVADOS });
  }

  const nomeCookie = nomeCookieSessao();
  const token = (await cookies()).get(nomeCookie)?.value;
  if (token) {
    await chamarApiServidor('/auth/logout', {
      metodo: 'POST',
      token,
      ipCliente: extrairIpCliente(req.headers),
    }).catch(() => undefined);
  }

  const resposta = NextResponse.json({ ok: true }, { status: 200, headers: CABECALHOS_PRIVADOS });
  resposta.cookies.set(nomeCookie, '', { ...opcoesCookieSessao(), maxAge: 0 });
  return resposta;
}
