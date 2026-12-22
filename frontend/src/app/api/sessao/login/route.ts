import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  ERRO_API_INDISPONIVEL,
  extrairIpCliente,
  lerCorpoJson,
  nomeCookieSessao,
  opcoesCookieSessao,
  respostaCorpoGrande,
} from '@/lib/api-client';
import { validarCsrfMutacao } from '@/lib/csrf';
import type { Usuario } from '@/lib/tipos';

export async function POST(req: NextRequest) {
  const csrf = validarCsrfMutacao(req);
  if (!csrf.ok) {
    return NextResponse.json({ message: 'Origem da requisição não permitida.' }, { status: 403, headers: CABECALHOS_PRIVADOS });
  }

  const lido = await lerCorpoJson(req);
  if (lido.grandeDemais) return respostaCorpoGrande();
  const corpo = lido.corpo as {
    codigoEmpresa?: string;
    email?: string;
    senha?: string;
  } | null;
  if (!corpo?.codigoEmpresa || !corpo?.email || !corpo?.senha) {
    return NextResponse.json(
      { message: 'Informe código da empresa, e-mail e senha.' },
      { status: 400, headers: CABECALHOS_PRIVADOS },
    );
  }

  const res = await chamarApiServidor<{ accessToken: string; usuario: Usuario }>('/auth/login', {
    metodo: 'POST',
    corpo: { codigoEmpresa: corpo.codigoEmpresa, email: corpo.email, senha: corpo.senha },
    ipCliente: extrairIpCliente(req.headers),
  });

  if (!res.ok) {
    return NextResponse.json(
      {
        message:
          res.status >= 500 ? ERRO_API_INDISPONIVEL.message : 'Credenciais inválidas ou conta temporariamente bloqueada.',
      },
      { status: res.status, headers: CABECALHOS_PRIVADOS },
    );
  }

  const resposta = NextResponse.json({ usuario: res.dados.usuario }, { status: 200, headers: CABECALHOS_PRIVADOS });
  resposta.cookies.set(nomeCookieSessao(), res.dados.accessToken, opcoesCookieSessao());
  return resposta;
}
