import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';
import { aparar, TEM_FUSO } from '../../../common/dto/entrada';

export class VendaColetaDto {
  @IdObrigatorio('Id da caçamba que está sendo vendida e coletada')
  cacambaId: number;

  @IdObrigatorio(
    'Id do material que está saindo na caçamba. Se o cadastro do material tiver nome de venda, ' +
      'a venda é registrada com esse nome',
  )
  materialId: number;

  @ApiProperty({
    example: 12430,
    description:
      'Peso bruto (kg): a caçamba na balança, depois de escorrer o óleo. O líquido é calculado pelo sistema (bruto − tara)',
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

  @ApiPropertyOptional({
    example: '98765',
    maxLength: 50,
    description: 'Número da nota fiscal da venda. Se não for informado, a venda fica como NF pendente',
  })
  @IsOptional()
  @Transform(aparar) // texto só com espaços vira "não informado"
  @Length(1, 50, { message: 'numeroNf deve ter de 1 a 50 caracteres' })
  numeroNf?: string;

  @IdOpcionalNoCorpo(
    'Local fora de operação para onde a caçamba vai. Se não for informado, vai para o único ' +
      'local fora de operação ativo; havendo nenhum ou mais de um, é obrigatório',
  )
  localDestinoId?: number;

  @ApiPropertyOptional({ example: 'José da Silva', maxLength: 100, description: 'Motorista que retirou a caçamba' })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(100, { message: 'motorista deve ter no máximo 100 caracteres' })
  motorista?: string;

  @ApiPropertyOptional({
    example: '2026-11-02T08:30:00-03:00',
    description:
      'Quando a coleta aconteceu, com fuso (Z ou -03:00). Se não for informado, vale o momento do lançamento',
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
