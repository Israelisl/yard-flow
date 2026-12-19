import { BadRequestException, ValidationPipe, type Type } from '@nestjs/common';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

export async function validarDto<T>(
  metatype: Type<T>,
  valor: unknown,
  tipo: 'body' | 'query' = 'body',
): Promise<{ dto: T | null; erros: string[] }> {
  try {
    const dto = (await pipe.transform(valor, { type: tipo, metatype })) as T;
    return { dto, erros: [] };
  } catch (erro) {
    if (erro instanceof BadRequestException) {
      const mensagem = (erro.getResponse() as { message: string | string[] }).message;
      return { dto: null, erros: Array.isArray(mensagem) ? mensagem : [mensagem] };
    }
    throw erro;
  }
}
