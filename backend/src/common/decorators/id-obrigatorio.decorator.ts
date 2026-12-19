import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { INT4_MAX } from '../dto/id-param.dto';

export function IdObrigatorio(descricao: string) {
  return applyDecorators(
    ApiProperty({ description: descricao, example: 1, minimum: 1, maximum: INT4_MAX }),
    IsInt({ message: '$property deve ser um número inteiro' }),
    Min(1, { message: '$property deve ser maior que zero' }),
    Max(INT4_MAX, { message: '$property fora do intervalo permitido' }),
  );
}
