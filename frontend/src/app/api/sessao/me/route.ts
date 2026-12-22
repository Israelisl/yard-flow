import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  extrairIpCliente,
  nomeCookieSessao,
  opcoesCookieSessao,
} from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export async function GET(req: NextRequest) {
  const nomeCookie = nomeCookieSessao();
  const token = (await cookies()).get(nomeCookie)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Não autenticado.' }, { status: 401, headers: CABECALHOS_PRIVADOS });
  }

  const res = await chamarApiServidor<Usuario>('/auth/me', {
    token,
    ipCliente: extrairIpCliente(req.headers),
  });
  if (!res.ok && res.status !== 401) {
    return NextResponse.json(res.erro, { status: res.status, headers: CABECALHOS_PRIVADOS });
  }
  if (!res.ok) {
    const resposta = NextResponse.json({ message: 'Sessão expirada.' }, { status: 401, headers: CABECALHOS_PRIVADOS });
    resposta.cookies.set(nomeCookie, '', { ...opcoesCookieSessao(), maxAge: 0 });
    return resposta;
  }

  return NextResponse.json({ usuario: res.dados }, { status: 200, headers: CABECALHOS_PRIVADOS });
}
