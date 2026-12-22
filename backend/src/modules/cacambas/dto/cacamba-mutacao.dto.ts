import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';
import { INT4_MAX } from '../../../common/dto/id-param.dto';
import { perfilUsoEnum, tipoRecipienteEnum } from '../../../db/schema';

const TIPOS_RECIPIENTE = tipoRecipienteEnum.enumValues;
const PERFIS_USO = perfilUsoEnum.enumValues;

const limparNumero = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CriarCacambaDto {
  @ApiProperty({ description: 'Identificação da caçamba', maxLength: 50, example: 'R020' })
  @Transform(limparNumero)
  @IsString({ message: 'numero deve ser um texto' })
  @Length(1, 50, { message: 'numero deve ter de 1 a 50 caracteres' })
  numero!: string;

  @ApiProperty({ enum: TIPOS_RECIPIENTE })
  @IsIn(TIPOS_RECIPIENTE, { message: 'tipoRecipiente inválido' })
  tipoRecipiente!: (typeof TIPOS_RECIPIENTE)[number];

  @ApiProperty({ enum: PERFIS_USO })
  @IsIn(PERFIS_USO, { message: 'perfilUso inválido' })
  perfilUso!: (typeof PERFIS_USO)[number];

  @ApiProperty({ description: 'Tara padrão em kg', minimum: 1, maximum: 50000 })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'taraPadraoKg deve ser um número com até 2 casas decimais' })
  @Min(1, { message: 'taraPadraoKg deve ser maior que zero' })
  @Max(50000, { message: 'taraPadraoKg fora do intervalo permitido' })
  taraPadraoKg!: number;

  @IdObrigatorio('Id da transportadora proprietária')
  proprietarioId!: number;

  @IdOpcionalNoCorpo('Id do local inicial no pátio (opcional se for para unidade externa)')
  localId?: number;

  @IdOpcionalNoCorpo('Id da unidade externa inicial (opcional se estiver no pátio)')
  subcontratadaId?: number;

  @IdOpcionalNoCorpo('Id do material padrão (opcional)')
  materialPadraoId?: number;
}

export class AtualizarCacambaDto {
  @ApiPropertyOptional({ description: 'Nova identificação da caçamba', maxLength: 50 })
  @Omitivel()
  @Transform(limparNumero)
  @IsString({ message: 'numero deve ser um texto' })
  @Length(1, 50, { message: 'numero deve ter de 1 a 50 caracteres' })
  numero?: string;

  @ApiPropertyOptional({ enum: TIPOS_RECIPIENTE })
  @Omitivel()
  @IsIn(TIPOS_RECIPIENTE, { message: 'tipoRecipiente inválido' })
  tipoRecipiente?: (typeof TIPOS_RECIPIENTE)[number];

  @ApiPropertyOptional({ enum: PERFIS_USO })
  @Omitivel()
  @IsIn(PERFIS_USO, { message: 'perfilUso inválido' })
  perfilUso?: (typeof PERFIS_USO)[number];

  @ApiPropertyOptional({ description: 'Nova tara padrão em kg', minimum: 1, maximum: 50000 })
  @Omitivel()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'taraPadraoKg deve ser um número com até 2 casas decimais' })
  @Min(1, { message: 'taraPadraoKg deve ser maior que zero' })
  @Max(50000, { message: 'taraPadraoKg fora do intervalo permitido' })
  taraPadraoKg?: number;

  @Omitivel()
  @IdOpcionalNoCorpo('Novo id da transportadora proprietária')
  proprietarioId?: number;

  @ApiPropertyOptional({ nullable: true, description: 'Id do material padrão (null limpa)' })
  @IsOptional()
  @ValidateIf((_, valor) => valor !== null)
  @IsInt({ message: 'materialPadraoId deve ser um número inteiro' })
  @Min(1, { message: 'materialPadraoId deve ser maior que zero' })
  @Max(INT4_MAX, { message: 'materialPadraoId fora do intervalo permitido' })
  materialPadraoId?: number | null;
}
