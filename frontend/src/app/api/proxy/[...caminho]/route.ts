import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  ERRO_API_INDISPONIVEL,
  extrairIpCliente,
  lerCorpoJson,
  nomeCookieSessao,
  obterApiUrlServidor,
  opcoesCookieSessao,
  respostaCorpoGrande,
  TEMPO_LIMITE_API_MS,
} from '@/lib/api-client';
import { validarCsrfMutacao } from '@/lib/csrf';
import { validarCaminhoProxy } from '@/lib/proxy-allowlist';

type MetodoProxy = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

async function encaminhar(req: NextRequest, contexto: { params: Promise<{ caminho: string[] }> }, metodo: MetodoProxy) {
  const csrf = validarCsrfMutacao(req);
  if (!csrf.ok) {
    return NextResponse.json(
      { message: 'Origem da requisição não permitida.' },
      { status: 403, headers: CABECALHOS_PRIVADOS },
    );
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
      signal: AbortSignal.timeout(TEMPO_LIMITE_API_MS),
    }).catch(() => null);
    if (!resp) return NextResponse.json(ERRO_API_INDISPONIVEL, { status: 503, headers: CABECALHOS_PRIVADOS });
    if (!resp.ok) {
      // o motivo da API (período grande demais, por exemplo) é o que diz ao usuário o que ajustar
      const erro = resp.status < 500 ? await resp.json().catch(() => null) : null;
      const resposta = NextResponse.json(erro ?? { message: 'Não foi possível exportar o relatório.' }, {
        status: resp.status,
        headers: CABECALHOS_PRIVADOS,
      });
      if (resp.status === 401) {
        resposta.cookies.set(nomeCookie, '', { ...opcoesCookieSessao(), maxAge: 0 });
      }
      return resposta;
    }
    const bytes = await resp.arrayBuffer().catch(() => null);
    if (!bytes) return NextResponse.json(ERRO_API_INDISPONIVEL, { status: 503, headers: CABECALHOS_PRIVADOS });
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

  let corpo: unknown;
  if (metodo !== 'GET' && metodo !== 'DELETE') {
    const lido = await lerCorpoJson(req);
    if (lido.grandeDemais) return respostaCorpoGrande();
    corpo = lido.corpo;
  }
  const res = await chamarApiServidor<unknown>(`${caminhoValidado}${query}`, {
    metodo,
    token,
    corpo,
    ipCliente,
    chaveIdempotencia: req.headers.get('idempotency-key') ?? undefined,
  });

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
