import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  ERRO_API_INDISPONIVEL,
  extrairIpCliente,
  lerCorpoJson,
  nomeCookieDispositivo,
  nomeCookieSessao,
  opcoesCookieSessao,
  respostaCorpoGrande,
  VALIDADE_COOKIE_DISPOSITIVO_S,
} from '@/lib/api-client';
import { validarCsrfMutacao } from '@/lib/csrf';
import type { Usuario } from '@/lib/tipos';

export async function POST(req: NextRequest) {
  const csrf = validarCsrfMutacao(req);
  if (!csrf.ok) {
    return NextResponse.json(
      { message: 'Origem da requisição não permitida.' },
      { status: 403, headers: CABECALHOS_PRIVADOS },
    );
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

  // cookie alterado não pode virar erro de validação e impedir o login
  const dispositivo = req.cookies.get(nomeCookieDispositivo())?.value;
  const dispositivoValido = dispositivo && dispositivo.length <= 2000 ? dispositivo : undefined;

  const res = await chamarApiServidor<{ accessToken: string; usuario: Usuario; dispositivo?: string }>('/auth/login', {
    metodo: 'POST',
    corpo: {
      codigoEmpresa: corpo.codigoEmpresa,
      email: corpo.email,
      senha: corpo.senha,
      dispositivo: dispositivoValido,
    },
    ipCliente: extrairIpCliente(req.headers),
  });

  if (!res.ok) {
    return NextResponse.json(
      {
        message:
          res.status >= 500
            ? ERRO_API_INDISPONIVEL.message
            : res.status === 429
              ? res.erro.message
              : 'Credenciais inválidas ou conta temporariamente bloqueada.',
      },
      { status: res.status, headers: CABECALHOS_PRIVADOS },
    );
  }

  const resposta = NextResponse.json({ usuario: res.dados.usuario }, { status: 200, headers: CABECALHOS_PRIVADOS });
  resposta.cookies.set(nomeCookieSessao(), res.dados.accessToken, opcoesCookieSessao());
  if (res.dados.dispositivo) {
    resposta.cookies.set(nomeCookieDispositivo(), res.dados.dispositivo, {
      ...opcoesCookieSessao(),
      maxAge: VALIDADE_COOKIE_DISPOSITIVO_S,
    });
  }
  return resposta;
}
