import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { aparar } from '../../../common/dto/entrada';

export const PRIORIDADES_SUPORTE = ['BAIXA', 'NORMAL', 'URGENTE'] as const;
export type PrioridadeSuporte = (typeof PRIORIDADES_SUPORTE)[number];

export class AbrirChamadoDto {
  @ApiProperty({ example: 'Erro ao exportar movimentações' })
  @Transform(aparar)
  @IsString()
  @Length(3, 120, { message: 'Assunto deve ter entre 3 e 120 caracteres.' })
  assunto!: string;

  @ApiProperty({ example: 'Ao clicar em exportar apareceu o requestId abc-123.' })
  @Transform(aparar)
  @IsString()
  @Length(5, 2000, { message: 'Mensagem deve ter entre 5 e 2000 caracteres.' })
  mensagem!: string;

  @ApiPropertyOptional({ enum: PRIORIDADES_SUPORTE, default: 'NORMAL' })
  @IsOptional()
  @IsIn(PRIORIDADES_SUPORTE)
  prioridade?: PrioridadeSuporte;
}

export class EnviarFeedbackDto {
  @ApiProperty({ example: 'Sugestão de filtro por material' })
  @Transform(aparar)
  @IsString()
  @Length(3, 120, { message: 'Assunto deve ter entre 3 e 120 caracteres.' })
  assunto!: string;

  @ApiProperty({ example: 'Seria útil salvar o último filtro usado no painel.' })
  @Transform(aparar)
  @IsString()
  @Length(5, 2000, { message: 'Mensagem deve ter entre 5 e 2000 caracteres.' })
  mensagem!: string;
}
