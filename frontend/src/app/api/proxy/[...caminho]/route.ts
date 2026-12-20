import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { chamarApiServidor, NOME_COOKIE_SESSAO, obterApiUrlServidor, opcoesCookieSessao } from '@/lib/api-client';
import { validarCaminhoProxy } from '@/lib/proxy-allowlist';

async function encaminhar(
  req: NextRequest,
  contexto: { params: Promise<{ caminho: string[] }> },
  metodo: 'GET' | 'POST' | 'PATCH',
) {
  const token = (await cookies()).get(NOME_COOKIE_SESSAO)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Não autenticado.' }, { status: 401 });
  }

  const { caminho: segmentos } = await contexto.params;
  const caminhoValidado = validarCaminhoProxy(segmentos);
  if (!caminhoValidado) {
    return NextResponse.json({ message: 'Rota não permitida.' }, { status: 400 });
  }

  const query = req.nextUrl.search;
  if (metodo === 'GET' && caminhoValidado.startsWith('/relatorios/')) {
    const resp = await fetch(`${obterApiUrlServidor()}${caminhoValidado}${query}`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!resp.ok) {
      const resposta = NextResponse.json({ message: 'Não foi possível exportar o relatório.' }, { status: resp.status });
      if (resp.status === 401) {
        resposta.cookies.set(NOME_COOKIE_SESSAO, '', { ...opcoesCookieSessao(), maxAge: 0 });
      }
      return resposta;
    }
    const bytes = await resp.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'content-type':
          resp.headers.get('content-type') ?? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': resp.headers.get('content-disposition') ?? 'attachment; filename="relatorio.xlsx"',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  const corpo = metodo === 'GET' ? undefined : await req.json().catch(() => undefined);
  const res = await chamarApiServidor<unknown>(`${caminhoValidado}${query}`, { metodo, token, corpo });

  if (!res.ok) {
    const resposta = NextResponse.json(res.erro, { status: res.status });
    if (res.status === 401) {
      resposta.cookies.set(NOME_COOKIE_SESSAO, '', { ...opcoesCookieSessao(), maxAge: 0 });
    }
    return resposta;
  }

  return NextResponse.json(res.dados, { status: res.status });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ caminho: string[] }> }) {
  return encaminhar(req, ctx, 'GET');
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ caminho: string[] }> }) {
  return encaminhar(req, ctx, 'POST');
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ caminho: string[] }> }) {
  return encaminhar(req, ctx, 'PATCH');
}
