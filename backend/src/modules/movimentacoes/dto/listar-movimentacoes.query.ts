import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, Matches, Max, Min } from 'class-validator';
import { paraBooleano } from '../../../common/dto/entrada';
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

  @ApiPropertyOptional({ description: 'true lista só as vendas não estornadas e sem NF; false, todo o resto' })
  @IsOptional()
  @Transform(paraBooleano)
  @IsBoolean({ message: 'nfPendente deve ser true ou false' })
  nfPendente?: boolean;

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

/** Exportação: sem paginação e com período obrigatório, em dias do calendário de São Paulo. */
export class ExportarMovimentacoesQuery extends OmitType(ListarMovimentacoesQuery, [
  'limite',
  'deslocamento',
] as const) {
  @ApiProperty({ example: '2026-12-01', description: 'Primeiro dia do período (YYYY-MM-DD)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'de deve estar no formato YYYY-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'de deve ser uma data que existe no calendário' })
  de: string;

  @ApiProperty({ example: '2026-12-31', description: 'Último dia do período, incluído (YYYY-MM-DD)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'ate deve estar no formato YYYY-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'ate deve ser uma data que existe no calendário' })
  ate: string;
}
