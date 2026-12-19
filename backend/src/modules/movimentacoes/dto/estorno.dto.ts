import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { aparar } from '../../../common/dto/entrada';

export class EstornoDto {
  @ApiProperty({
    example: 'Lançamento duplicado por erro de digitação da caçamba',
    minLength: 5,
    maxLength: 1000,
    description: 'Justificativa obrigatória para o estorno (trilha de auditoria)',
  })
  @Transform(aparar)
  @IsString({ message: 'justificativa deve ser um texto' })
  @Length(5, 1000, { message: 'justificativa deve ter de 5 a 1000 caracteres' })
  justificativa: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'observacao deve ter no máximo 1000 caracteres' })
  observacao?: string;
}
