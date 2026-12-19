import { NextResponse } from 'next/server';
import { NOME_COOKIE_SESSAO, opcoesCookieSessao } from '@/lib/api-client';

export async function POST() {
  const resposta = NextResponse.json({ ok: true }, { status: 200 });
  resposta.cookies.set(NOME_COOKIE_SESSAO, '', { ...opcoesCookieSessao(), maxAge: 0 });
  return resposta;
}
