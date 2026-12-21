import { Injectable, PipeTransform } from '@nestjs/common';

const UNICODE_INVISIVEL_OU_BIDI = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const CAMPOS_SENHA = new Set(['senha', 'senhaAtual', 'novaSenha']);

export function removerUnicodeInvisivel(valor: string): string {
  return valor.replace(UNICODE_INVISIVEL_OU_BIDI, '');
}

function sanitizarValor(valor: unknown, chave?: string): unknown {
  if (chave && CAMPOS_SENHA.has(chave)) return valor;
  if (typeof valor === 'string') return removerUnicodeInvisivel(valor);
  if (valor instanceof Date) return valor;
  if (Array.isArray(valor)) return valor.map((item) => sanitizarValor(item));
  if (valor !== null && typeof valor === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      saida[k] = sanitizarValor(v, k);
    }
    return saida;
  }
  return valor;
}

@Injectable()
export class SanitizarUnicodePipe implements PipeTransform {
  transform(value: unknown): unknown {
    return sanitizarValor(value);
  }
}
