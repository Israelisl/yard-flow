import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { chamarApiServidor, NOME_COOKIE_SESSAO, opcoesCookieSessao } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

const CABECALHOS_PRIVADOS = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
};

export async function GET() {
  const token = (await cookies()).get(NOME_COOKIE_SESSAO)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Não autenticado.' }, { status: 401, headers: CABECALHOS_PRIVADOS });
  }

  const res = await chamarApiServidor<Usuario>('/auth/me', { token });
  if (!res.ok) {
    const resposta = NextResponse.json({ message: 'Sessão expirada.' }, { status: 401, headers: CABECALHOS_PRIVADOS });
    resposta.cookies.set(NOME_COOKIE_SESSAO, '', { ...opcoesCookieSessao(), maxAge: 0 });
    return resposta;
  }

  return NextResponse.json({ usuario: res.dados }, { status: 200, headers: CABECALHOS_PRIVADOS });
}
