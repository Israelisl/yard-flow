import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { aparar, TEM_FUSO } from '../../../common/dto/entrada';

export class SaidaVaziaDto {
  @IdObrigatorio('Id da caçamba que está saindo')
  cacambaId: number;

  @IdObrigatorio('Id da subcontratada para onde ela vai')
  subcontratadaId: number;

  @IdObrigatorio('Id do material para o qual a caçamba está sendo enviada')
  materialId: number;

  @ApiPropertyOptional({ example: 'José da Silva', maxLength: 100 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(100, { message: 'motorista deve ter no máximo 100 caracteres' })
  motorista?: string;

  @ApiPropertyOptional({
    example: 2430,
    description: 'Tara (kg) desta viagem. Se não for informada, vale a tara cadastrada da caçamba',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'taraKg deve ser um número com até 2 casas decimais' })
  @Min(0.01, { message: 'taraKg deve ser maior que zero' })
  @Max(100000, { message: 'taraKg fora do intervalo permitido' })
  taraKg?: number;

  @ApiPropertyOptional({
    example: '2026-11-02T08:30:00-03:00',
    description: 'Quando a saída aconteceu, com fuso (Z ou -03:00). Se não for informado, vale o momento do lançamento',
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
