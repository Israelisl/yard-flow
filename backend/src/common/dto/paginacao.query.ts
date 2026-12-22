import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { INT4_MAX } from './id-param.dto';

export const LIMITE_LISTAGEM = 1000;

export class PaginacaoQuery {
  @ApiPropertyOptional({ minimum: 1, maximum: LIMITE_LISTAGEM, default: LIMITE_LISTAGEM })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limite deve ser um número inteiro' })
  @Min(1, { message: 'limite deve ser maior que zero' })
  @Max(LIMITE_LISTAGEM, { message: `limite deve ser no máximo ${LIMITE_LISTAGEM}` })
  limite?: number;

  @ApiPropertyOptional({ minimum: 0, default: 0, description: 'Quantos registros pular (paginação)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'deslocamento deve ser um número inteiro' })
  @Min(0, { message: 'deslocamento não pode ser negativo' })
  @Max(INT4_MAX, { message: 'deslocamento fora do intervalo permitido' })
  deslocamento?: number;
}
