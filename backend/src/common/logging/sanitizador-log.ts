import { obterTenantAtual } from '../../db/tenant-db.service';
import { obterRequestIdAtual } from './request-context';

export const RETENCAO_LOGS_OPERACIONAIS_DIAS = 90;

const CHAVE_SENSIVEL =
  /senha|password|passphrase|secret|segredo|token|cookie|authorization|set-cookie|apikey|api_key|email|cpf|cnpj|chave|totp|mfa|codigo_recuperacao|credencial/i;

const PADROES_VALOR_SENSIVEL: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDIGIDO]'],
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '[JWT_REDIGIDO]'],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL_REDIGIDO]'],
  [/\b(?:__Host-)?[A-Za-z0-9_-]*sess(?:ao|ion)[A-Za-z0-9_-]*=[^;\s]+/gi, '[COOKIE_REDIGIDO]'],
];

const PROFUNDIDADE_MAXIMA = 5;
const TAMANHO_TEXTO_MAXIMO = 300;

export function sanitizarTextoLog(valor: string): string {
  // Remove CR/LF e caracteres de controle para impedir log forging
  let limpo = Array.from(valor)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 0x20 || code === 0x7f ? ' ' : ch;
    })
    .join('')
    .trim();
  for (const [regex, substituto] of PADROES_VALOR_SENSIVEL) {
    limpo = limpo.replace(regex, substituto);
  }
  if (limpo.length > TAMANHO_TEXTO_MAXIMO) {
    return `${limpo.slice(0, TAMANHO_TEXTO_MAXIMO)}...`;
  }
  return limpo;
}

export function sanitizarValorLog(valor: unknown, profundidade = 0): unknown {
  if (valor === null || valor === undefined) return valor;
  if (typeof valor === 'string') return sanitizarTextoLog(valor);
  if (typeof valor === 'number' || typeof valor === 'boolean') return valor;
  if (valor instanceof Date) return valor.toISOString();
  if (profundidade >= PROFUNDIDADE_MAXIMA) return '[PROFUNDIDADE_LIMITE]';

  if (Array.isArray(valor)) {
    return valor.slice(0, 50).map((item) => sanitizarValorLog(item, profundidade + 1));
  }

  if (typeof valor === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [chave, val] of Object.entries(valor as Record<string, unknown>)) {
      if (CHAVE_SENSIVEL.test(chave)) {
        saida[chave] = '[REDIGIDO]';
      } else {
        saida[chave] = sanitizarValorLog(val, profundidade + 1);
      }
    }
    return saida;
  }

  return '[TIPO_NAO_SERIALIZAVEL]';
}

export function sanitizarObjetoLog(objeto: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!objeto) return null;
  return sanitizarValorLog(objeto) as Record<string, unknown>;
}

export type NivelLogEstruturado = 'info' | 'warn' | 'error';

export function formatarLogEstruturado(
  nivel: NivelLogEstruturado,
  evento: string,
  detalhes: Record<string, unknown> = {},
): string {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    nivel,
    evento: sanitizarTextoLog(evento),
    retencaoDias: RETENCAO_LOGS_OPERACIONAIS_DIAS,
  };

  const requestId = obterRequestIdAtual();
  if (requestId) payload.requestId = requestId;

  const tenantId = obterTenantAtual();
  if (tenantId) payload.tenantId = tenantId;

  const sanitizado = sanitizarObjetoLog(detalhes);
  if (sanitizado) {
    Object.assign(payload, sanitizado);
  }

  return JSON.stringify(payload);
}
