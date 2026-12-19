import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { INT4_MAX } from '../dto/id-param.dto';

// filtro opcional por id (?localId=3): número inteiro entre 1 e o maior valor do Postgres
export function IdOpcional(descricao: string) {
  return applyDecorators(
    ApiPropertyOptional({ description: descricao, minimum: 1, maximum: INT4_MAX }),
    IsOptional(),
    Type(() => Number),
    IsInt({ message: '$property deve ser um número inteiro' }),
    Min(1, { message: '$property deve ser maior que zero' }),
    Max(INT4_MAX, { message: '$property fora do intervalo permitido' }),
  );
}
