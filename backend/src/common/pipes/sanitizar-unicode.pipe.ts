import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

// Cc sem tab/quebras e Cs (surrogate solto): o Postgres recusa o NUL e o XML do .xlsx recusa os demais
const UNICODE_INVISIVEL_OU_CONTROLE =
  /(?![\t\n\r])\p{Cc}|\p{Cs}|[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\uFFFE\uFFFF]/gu;
const PROFUNDIDADE_MAXIMA = 20;
const CAMPOS_SENHA = new Set(['senha', 'senhaAtual', 'novaSenha']);

export function removerUnicodeInvisivel(valor: string): string {
  return valor.replace(UNICODE_INVISIVEL_OU_CONTROLE, '');
}

function sanitizarValor(valor: unknown, chave?: string, profundidade = 0): unknown {
  if (profundidade > PROFUNDIDADE_MAXIMA) throw new BadRequestException('Corpo da requisição com níveis demais.');
  if (chave && CAMPOS_SENHA.has(chave)) return valor;
  if (typeof valor === 'string') return removerUnicodeInvisivel(valor);
  if (valor instanceof Date) return valor;
  if (Array.isArray(valor)) return valor.map((item) => sanitizarValor(item, undefined, profundidade + 1));
  if (valor !== null && typeof valor === 'object') {
    // fromEntries cria chave própria: atribuir saida['__proto__'] trocaria o protótipo
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, sanitizarValor(v, k, profundidade + 1)]));
  }
  return valor;
}

@Injectable()
export class SanitizarUnicodePipe implements PipeTransform {
  transform(value: unknown): unknown {
    return sanitizarValor(value);
  }
}
