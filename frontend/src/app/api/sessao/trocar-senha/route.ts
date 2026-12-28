import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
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
    return NextResponse.json(
      { message: 'Origem da requisição não permitida.' },
      { status: 403, headers: CABECALHOS_PRIVADOS },
    );
  }

  const nomeCookie = nomeCookieSessao();
  const token = req.cookies.get(nomeCookie)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Sessão ausente.' }, { status: 401, headers: CABECALHOS_PRIVADOS });
  }

  const lido = await lerCorpoJson(req);
  if (lido.grandeDemais) return respostaCorpoGrande();
  const corpo = lido.corpo as { senhaAtual?: string; novaSenha?: string } | null;
  if (!corpo?.senhaAtual || !corpo?.novaSenha) {
    return NextResponse.json(
      { message: 'Informe a senha atual e a nova senha.' },
      { status: 400, headers: CABECALHOS_PRIVADOS },
    );
  }

  const res = await chamarApiServidor<{ accessToken: string; usuario: Usuario }>('/auth/trocar-senha', {
    metodo: 'POST',
    token,
    corpo: { senhaAtual: corpo.senhaAtual, novaSenha: corpo.novaSenha },
    ipCliente: extrairIpCliente(req.headers),
  });

  if (!res.ok) {
    const msg = Array.isArray(res.erro.message) ? res.erro.message[0] : res.erro.message;
    return NextResponse.json(
      { message: msg || 'Não foi possível atualizar a senha.' },
      { status: res.status, headers: CABECALHOS_PRIVADOS },
    );
  }

  const resposta = NextResponse.json({ usuario: res.dados.usuario }, { status: 200, headers: CABECALHOS_PRIVADOS });
  resposta.cookies.set(nomeCookie, res.dados.accessToken, opcoesCookieSessao());
  return resposta;
}
