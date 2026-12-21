const METODOS_MUTACAO = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export interface ResultadoCsrf {
  ok: boolean;
  motivo?: string;
}

export interface RequisicaoCsrf {
  method: string;
  headers: Pick<Headers, 'get'>;
  nextUrl: { protocol: string };
}

function origemEsperada(req: Pick<RequisicaoCsrf, 'headers' | 'nextUrl'>): string | null {
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host'))?.split(',')[0]?.trim();
  if (!host) return null;
  const protoHeader = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = protoHeader || req.nextUrl.protocol.replace(/:$/, '') || 'http';
  return `${proto}://${host}`.toLowerCase();
}

/**
 * Validação CSRF para mutações no BFF (POST, PATCH, PUT, DELETE):
 * 1. Checa Sec-Fetch-Site (se presente, só aceita same-origin).
 * 2. Exige Origin ou Referer (recusa quando ambos ausentes).
 * 3. Garante que a origem coincide exatamente com a origem da aplicação.
 */
export function validarCsrfMutacao(req: RequisicaoCsrf): ResultadoCsrf {
  if (!METODOS_MUTACAO.has(req.method.toUpperCase())) {
    return { ok: true };
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return { ok: false, motivo: 'Sec-Fetch-Site inválido para mutação.' };
  }

  const esperada = origemEsperada(req);
  if (!esperada) {
    return { ok: false, motivo: 'Host ausente na requisição.' };
  }

  const origin = req.headers.get('origin')?.trim();
  if (origin) {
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
