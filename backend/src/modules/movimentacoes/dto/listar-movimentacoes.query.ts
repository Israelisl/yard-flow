import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { INT4_MAX } from '../../../common/dto/id-param.dto';
import { IdOpcional } from '../../../common/decorators/id-opcional.decorator';
import { tipoOperacaoEnum } from '../../../db/schema';

export const LIMITE_PADRAO = 50;
export const LIMITE_MAXIMO = 200;

export class ListarMovimentacoesQuery {
  @IdOpcional('Id da caçamba')
  cacambaId?: number;

  @IdOpcional('Id da subcontratada')
  subcontratadaId?: number;

  @ApiPropertyOptional({ enum: tipoOperacaoEnum.enumValues })
  @IsOptional()
  @IsIn(tipoOperacaoEnum.enumValues, { message: 'tipoOperacao inválido' })
  tipoOperacao?: (typeof tipoOperacaoEnum.enumValues)[number];

  @ApiPropertyOptional({ minimum: 1, maximum: LIMITE_MAXIMO, default: LIMITE_PADRAO })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limite deve ser um número inteiro' })
  @Min(1, { message: 'limite deve ser maior que zero' })
  @Max(LIMITE_MAXIMO, { message: `limite deve ser no máximo ${LIMITE_MAXIMO}` })
  limite?: number;

  @ApiPropertyOptional({ minimum: 0, default: 0, description: 'Quantas movimentações pular (paginação)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'deslocamento deve ser um número inteiro' })
  @Min(0, { message: 'deslocamento não pode ser negativo' })
  @Max(INT4_MAX, { message: 'deslocamento fora do intervalo permitido' })
  deslocamento?: number;
}
