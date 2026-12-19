import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { INT4_MAX } from '../dto/id-param.dto';

export function IdOpcionalNoCorpo(descricao: string) {
  return applyDecorators(
    ApiPropertyOptional({ description: descricao, example: 1, minimum: 1, maximum: INT4_MAX }),
    IsOptional(),
    IsInt({ message: '$property deve ser um número inteiro' }),
    Min(1, { message: '$property deve ser maior que zero' }),
    Max(INT4_MAX, { message: '$property fora do intervalo permitido' }),
  );
}
