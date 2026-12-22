import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { aparar } from '../../../common/dto/entrada';

export class CriarProgramacaoDto {
  @IdObrigatorio('Id da caçamba cheia (e não bloqueada) a programar para coleta')
  cacambaId: number;

  @IdObrigatorio('Id da compradora que realizará a coleta')
  compradoraId: number;

  @ApiProperty({ example: '2026-12-20', description: 'Data prevista da coleta no formato YYYY-MM-DD' })
  @IsString({ message: 'dataPrevista deve ser uma data YYYY-MM-DD' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dataPrevista deve estar no formato YYYY-MM-DD' })
  @IsISO8601({ strict: true }, { message: 'dataPrevista deve ser uma data que existe no calendário' })
  dataPrevista: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'observacao deve ter no máximo 1000 caracteres' })
  observacao?: string;
}
