import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { Omitivel } from '../decorators/omitivel.decorator';

export const limparNome = (valor: unknown) => (typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : valor);

export function NomeDeCadastro(descricao: string, opcional = false) {
  return applyDecorators(
    opcional
      ? ApiPropertyOptional({ description: descricao, maxLength: 100 })
      : ApiProperty({ description: descricao, maxLength: 100 }),
    ...(opcional ? [Omitivel()] : []),
    Transform(({ value }) => limparNome(value)),
    IsString({ message: 'nome deve ser um texto' }),
    Length(1, 100, { message: 'nome deve ter de 1 a 100 caracteres' }),
  );
}
