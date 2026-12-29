import { NextRequest, NextResponse } from 'next/server';
import {
  CABECALHOS_PRIVADOS,
  chamarApiServidor,
  extrairIpCliente,
  lerCorpoJson,
  respostaCorpoGrande,
} from '@/lib/api-client';
import { validarCsrfMutacao } from '@/lib/csrf';
import { extrairMensagemErro } from '@/lib/api-navegador';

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
  const corpo = lido.corpo as { codigoEmpresa?: string; email?: string } | null;
  if (!corpo?.codigoEmpresa || !corpo?.email) {
    return NextResponse.json(
      { message: 'Informe o código da empresa e o e-mail.' },
      { status: 400, headers: CABECALHOS_PRIVADOS },
    );
  }

  const res = await chamarApiServidor<{ message: string }>('/auth/esqueci-senha', {
    metodo: 'POST',
    corpo: { codigoEmpresa: corpo.codigoEmpresa, email: corpo.email },
    ipCliente: extrairIpCliente(req.headers),
  });
  if (!res.ok) {
    const message =
      res.status === 429
        ? 'Muitos pedidos deste endereço. Aguarde 1 minuto e tente de novo.'
        : extrairMensagemErro(res.erro);
    return NextResponse.json({ message }, { status: res.status, headers: CABECALHOS_PRIVADOS });
  }
  return NextResponse.json({ message: res.dados.message }, { status: 200, headers: CABECALHOS_PRIVADOS });
}
