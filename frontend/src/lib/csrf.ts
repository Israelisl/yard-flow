const METODOS_MUTACAO = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const ORIGEM_DEV_PADRAO = 'http://localhost:3001';

export interface ResultadoCsrf {
  ok: boolean;
  motivo?: string;
}

export interface RequisicaoCsrf {
  method: string;
  headers: Pick<Headers, 'get'>;
  nextUrl?: { protocol: string };
}

/**
 * Resolve a origem pública esperada exclusivamente a partir de APP_PUBLIC_ORIGIN.
 * Nunca confia em Host ou X-Forwarded-Host da requisição.
 * Em produção, falha no boot se a variável estiver ausente ou inválida.
 */
export function resolverOrigemPublica(env: Record<string, string | undefined> = process.env): string {
  const valor = env.APP_PUBLIC_ORIGIN?.trim();
  const emProducao = env.NODE_ENV === 'production';

  if (!valor) {
    if (emProducao) {
      throw new Error('APP_PUBLIC_ORIGIN é obrigatória em produção.');
    }
    return ORIGEM_DEV_PADRAO;
  }

  let parsed: URL;
  try {
    parsed = new URL(valor);
  } catch {
    throw new Error('APP_PUBLIC_ORIGIN deve ser uma URL válida (ex.: https://app.exemplo.com).');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('APP_PUBLIC_ORIGIN deve usar protocolo http ou https.');
  }

  return parsed.origin.toLowerCase();
}

/**
 * Validação CSRF para mutações no BFF (POST, PATCH, PUT, DELETE):
 * 1. Checa Sec-Fetch-Site (se presente, só aceita same-origin).
 * 2. Exige Origin ou Referer (recusa quando ambos ausentes ou Origin: null).
 * 3. Garante que a origem coincide exatamente com APP_PUBLIC_ORIGIN.
 */
export function validarCsrfMutacao(
  req: RequisicaoCsrf,
  origemEsperada: string = resolverOrigemPublica(),
): ResultadoCsrf {
  if (!METODOS_MUTACAO.has(req.method.toUpperCase())) {
    return { ok: true };
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return { ok: false, motivo: 'Sec-Fetch-Site inválido para mutação.' };
  }

  const esperada = origemEsperada.toLowerCase();

  const origin = req.headers.get('origin')?.trim();
  if (origin) {
    if (origin.toLowerCase() === 'null') {
      return { ok: false, motivo: 'Origin nulo recusado em mutação.' };
    }
    try {
      const normalizada = new URL(origin).origin.toLowerCase();
      return normalizada === esperada
        ? { ok: true }
        : { ok: false, motivo: 'Origin divergente da aplicação.' };
    } catch {
      return { ok: false, motivo: 'Origin malformado.' };
    }
  }

  const referer = req.headers.get('referer')?.trim();
  if (referer) {
    try {
      const normalizada = new URL(referer).origin.toLowerCase();
      return normalizada === esperada
        ? { ok: true }
        : { ok: false, motivo: 'Referer divergente da aplicação.' };
    } catch {
      return { ok: false, motivo: 'Referer malformado.' };
    }
  }

  return { ok: false, motivo: 'Origin e Referer ausentes em mutação.' };
}
