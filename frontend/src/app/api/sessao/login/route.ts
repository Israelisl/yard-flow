import { NextResponse } from 'next/server';
import { chamarApiServidor, NOME_COOKIE_SESSAO, opcoesCookieSessao } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => null)) as { email?: string; senha?: string } | null;
  if (!corpo?.email || !corpo?.senha) {
    return NextResponse.json({ message: 'Informe e-mail e senha.' }, { status: 400 });
  }

  const res = await chamarApiServidor<{ accessToken: string; usuario: Usuario }>('/auth/login', {
    metodo: 'POST',
    corpo: { email: corpo.email, senha: corpo.senha },
  });

  if (!res.ok) {
    return NextResponse.json({ message: 'Credenciais inválidas ou conta temporariamente bloqueada.' }, { status: res.status });
  }

  const resposta = NextResponse.json({ usuario: res.dados.usuario }, { status: 200 });
  resposta.cookies.set(NOME_COOKIE_SESSAO, res.dados.accessToken, opcoesCookieSessao());
  return resposta;
}
