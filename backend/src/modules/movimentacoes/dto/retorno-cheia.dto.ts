import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';
import { aparar, TEM_FUSO } from '../../../common/dto/entrada';

export class RetornoCheiaDto {
  @IdObrigatorio('Id da caçamba que está voltando cheia da subcontratada')
  cacambaId: number;

  @ApiProperty({
    example: 12430,
    description: 'Peso bruto (kg): a caçamba cheia na balança. O líquido é calculado pelo sistema (bruto − tara)',
  })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'pesoBrutoKg deve ser um número com até 2 casas decimais' })
  @Min(0.01, { message: 'pesoBrutoKg deve ser maior que zero' })
  @Max(100000, { message: 'pesoBrutoKg fora do intervalo permitido' })
  pesoBrutoKg: number;

  @ApiPropertyOptional({
    example: 2430,
    description: 'Tara (kg) desta pesagem. Se não for informada, vale a tara cadastrada da caçamba',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'taraKg deve ser um número com até 2 casas decimais' })
  @Min(0.01, { message: 'taraKg deve ser maior que zero' })
  @Max(100000, { message: 'taraKg fora do intervalo permitido' })
  taraKg?: number;

  @ApiProperty({ example: '12345', maxLength: 50, description: 'Número da nota fiscal da subcontratada' })
  @Transform(aparar) // texto só com espaços vira "não informado" e cai na mensagem abaixo
  @Length(1, 50, { message: 'numeroNf é obrigatório e deve ter de 1 a 50 caracteres' })
  numeroNf: string;

  @ApiProperty({ example: 10000, description: 'Peso líquido (kg) que consta na NF da subcontratada' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'pesoNfKg deve ser um número com até 2 casas decimais' })
  @Min(0.01, { message: 'pesoNfKg deve ser maior que zero' })
  @Max(100000, { message: 'pesoNfKg fora do intervalo permitido' })
  pesoNfKg: number;

  @IdOpcionalNoCorpo(
    'Material que veio na caçamba. Se não for informado, vale o da saída; ' +
      'é obrigatório quando a caçamba não tem material registrado. Se for diferente do da saída, o sistema avisa',
  )
  materialId?: number;

  @IdOpcionalNoCorpo(
    'Local (de cheias ou misto) onde a caçamba fica. Obrigatório, exceto quando a divergência passa da ' +
      'tolerância: aí, sem local, ela vai para o único local misto ativo',
  )
  localDestinoId?: number;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Obrigatória quando a divergência entre o peso pesado e o da NF passa da tolerância',
  })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'justificativa deve ter no máximo 1000 caracteres' })
  justificativa?: string;

  @ApiPropertyOptional({ example: 'José da Silva', maxLength: 100 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(100, { message: 'motorista deve ter no máximo 100 caracteres' })
  motorista?: string;

  @ApiPropertyOptional({
    example: '2026-11-02T08:30:00-03:00',
    description:
      'Quando o retorno aconteceu, com fuso (Z ou -03:00). Se não for informado, vale o momento do lançamento',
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
