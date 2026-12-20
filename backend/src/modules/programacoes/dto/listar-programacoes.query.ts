import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { IdOpcional } from '../../../common/decorators/id-opcional.decorator';
import { statusProgramacaoEnum } from '../../../db/schema';

export class ListarProgramacoesQuery {
  @ApiPropertyOptional({ example: '2026-12-20', description: 'Filtra pela data prevista (YYYY-MM-DD)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dataPrevista deve estar no formato YYYY-MM-DD' })
  dataPrevista?: string;

  @ApiPropertyOptional({ enum: statusProgramacaoEnum.enumValues })
  @IsOptional()
  @IsIn(statusProgramacaoEnum.enumValues, { message: 'status inválido' })
  status?: (typeof statusProgramacaoEnum.enumValues)[number];

  @IdOpcional('Filtra por compradora')
  compradoraId?: number;
}
