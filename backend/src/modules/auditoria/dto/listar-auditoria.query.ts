import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ListarMovimentacoesQuery } from '../../movimentacoes/dto/listar-movimentacoes.query';

export class ListarAuditoriaQuery extends PickType(ListarMovimentacoesQuery, ['limite', 'deslocamento'] as const) {
  @ApiPropertyOptional({ example: 'PROGRAMACAO_CANCELADA' })
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'acao deve ter no máximo 80 caracteres' })
  acao?: string;

  @ApiPropertyOptional({ example: 'cacambas' })
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'alvoTipo deve ter no máximo 60 caracteres' })
  alvoTipo?: string;

  @ApiPropertyOptional({ description: 'Id do registro alterado' })
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'alvoId deve ter no máximo 120 caracteres' })
  alvoId?: string;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Primeiro dia (YYYY-MM-DD)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'de deve estar no formato YYYY-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'de deve ser uma data que existe no calendário' })
  de?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Último dia, incluído (YYYY-MM-DD)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'ate deve estar no formato YYYY-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'ate deve ser uma data que existe no calendário' })
  ate?: string;
}
