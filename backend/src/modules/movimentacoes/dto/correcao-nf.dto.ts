import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { aparar, TEM_FUSO } from '../../../common/dto/entrada';

export class CorrecaoNfDto {
  @IdObrigatorio('Id da caçamba bloqueada cuja NF da subcontratada será corrigida')
  cacambaId: number;

  @ApiPropertyOptional({
    example: '12346',
    maxLength: 50,
    description: 'Número correto da NF da subcontratada. Se não for informado, continua o atual',
  })
  @IsOptional()
  @Transform(aparar) // texto só com espaços vira "não informado"
  @Length(1, 50, { message: 'numeroNf deve ter de 1 a 50 caracteres' })
  numeroNf?: string;

  @ApiPropertyOptional({
    example: 10200,
    description: 'Peso líquido (kg) correto que consta na NF da subcontratada. Se não for informado, continua o atual',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'pesoNfKg deve ser um número com até 2 casas decimais' })
  @Min(0.01, { message: 'pesoNfKg deve ser maior que zero' })
  @Max(100000, { message: 'pesoNfKg fora do intervalo permitido' })
  pesoNfKg?: number;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Motivo da correção. Obrigatório quando a divergência continua acima da tolerância',
  })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'justificativa deve ter no máximo 1000 caracteres' })
  justificativa?: string;

  @ApiPropertyOptional({
    example: '2026-11-02T08:30:00-03:00',
    description:
      'Quando a correção aconteceu, com fuso (Z ou -03:00). Se não for informado, vale o momento do lançamento',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'dataHora deve estar no formato ISO 8601' })
  @Matches(TEM_FUSO, { message: 'dataHora deve incluir o fuso horário (ex.: Z ou -03:00)' })
  dataHora?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'observacao deve ter no máximo 1000 caracteres' })
  observacao?: string;
}
