import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  ERRO_API_INDISPONIVEL,
  extrairIpCliente,
  nomeCookieSessao,
  obterApiUrlServidor,
  opcoesCookieSessao,
} from '@/lib/api-client';
import { validarCsrfMutacao } from '@/lib/csrf';
import { validarCaminhoProxy } from '@/lib/proxy-allowlist';

type MetodoProxy = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

async function encaminhar(
  req: NextRequest,
  contexto: { params: Promise<{ caminho: string[] }> },
  metodo: MetodoProxy,
) {
  const csrf = validarCsrfMutacao(req);
  if (!csrf.ok) {
    return NextResponse.json({ message: 'Origem da requisição não permitida.' }, { status: 403, headers: CABECALHOS_PRIVADOS });
  }

  const nomeCookie = nomeCookieSessao();
  const token = (await cookies()).get(nomeCookie)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Não autenticado.' }, { status: 401, headers: CABECALHOS_PRIVADOS });
  }

  const { caminho: segmentos } = await contexto.params;
  const caminhoValidado = validarCaminhoProxy(segmentos);
  if (!caminhoValidado) {
    return NextResponse.json({ message: 'Rota não permitida.' }, { status: 400, headers: CABECALHOS_PRIVADOS });
  }

  const ipCliente = extrairIpCliente(req.headers);
  const query = req.nextUrl.search;
  if (metodo === 'GET' && caminhoValidado.startsWith('/relatorios/')) {
    const resp = await fetch(`${obterApiUrlServidor()}${caminhoValidado}${query}`, {
      headers: {
        authorization: `Bearer ${token}`,
        ...(ipCliente ? { 'x-forwarded-for': ipCliente } : {}),
      },
      cache: 'no-store',
    }).catch(() => null);
    if (!resp) return NextResponse.json(ERRO_API_INDISPONIVEL, { status: 503, headers: CABECALHOS_PRIVADOS });
    if (!resp.ok) {
      const resposta = NextResponse.json(
        { message: 'Não foi possível exportar o relatório.' },
        { status: resp.status, headers: CABECALHOS_PRIVADOS },
      );
      if (resp.status === 401) {
        resposta.cookies.set(nomeCookie, '', { ...opcoesCookieSessao(), maxAge: 0 });
      }
      return resposta;
    }
    const bytes = await resp.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        ...CABECALHOS_PRIVADOS,
        'content-type':
          resp.headers.get('content-type') ?? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': resp.headers.get('content-disposition') ?? 'attachment; filename="relatorio.xlsx"',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  const corpo = metodo === 'GET' || metodo === 'DELETE' ? undefined : await req.json().catch(() => undefined);
  const res = await chamarApiServidor<unknown>(`${caminhoValidado}${query}`, { metodo, token, corpo, ipCliente });

  if (!res.ok) {
    const resposta = NextResponse.json(res.erro, { status: res.status, headers: CABECALHOS_PRIVADOS });
    if (res.status === 401) {
      resposta.cookies.set(nomeCookie, '', { ...opcoesCookieSessao(), maxAge: 0 });
    }
    return resposta;
  }

  return NextResponse.json(res.dados, { status: res.status, headers: CABECALHOS_PRIVADOS });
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

export async function PUT(req: NextRequest, ctx: { params: Promise<{ caminho: string[] }> }) {
  return encaminhar(req, ctx, 'PUT');
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ caminho: string[] }> }) {
  return encaminhar(req, ctx, 'DELETE');
}
