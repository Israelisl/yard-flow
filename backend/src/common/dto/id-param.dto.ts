import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

// maior valor que cabe em uma coluna integer do Postgres
export const INT4_MAX = 2147483647;

export class IdParam {
  @ApiProperty({ example: 1, minimum: 1, maximum: INT4_MAX })
  @Type(() => Number)
  @IsInt({ message: 'id deve ser um número inteiro' })
  @Min(1, { message: 'id deve ser maior que zero' })
  @Max(INT4_MAX, { message: 'id fora do intervalo permitido' })
  id: number;
}
