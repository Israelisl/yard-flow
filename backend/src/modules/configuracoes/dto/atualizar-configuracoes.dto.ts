import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';

export class RotulosPerfisDto {
  @ApiPropertyOptional({ example: 'Administrador' })
  @Omitivel()
  @IsString()
  @Length(2, 40)
  ADMIN?: string;

  @ApiPropertyOptional({ example: 'Controle' })
  @Omitivel()
  @IsString()
  @Length(2, 40)
  CONTROLE?: string;

  @ApiPropertyOptional({ example: 'Logística' })
  @Omitivel()
  @IsString()
  @Length(2, 40)
  LOGISTICA?: string;

  @ApiPropertyOptional({ example: 'Auditor' })
  @Omitivel()
  @IsString()
  @Length(2, 40)
  AUDITOR?: string;
}

export class AtualizarConfiguracoesDto {
  @ApiPropertyOptional({ type: RotulosPerfisDto })
  @Omitivel()
  @ValidateNested()
  @Type(() => RotulosPerfisDto)
  rotulosPerfis?: RotulosPerfisDto;

  @ApiPropertyOptional({ description: 'Permite que o perfil AUDITOR veja o nome real do motorista (auditado).' })
  @Omitivel()
  @IsBoolean()
  auditorVerMotoristaReal?: boolean;

  @ApiPropertyOptional({
    description: 'Exibe o indicador de Pátio interno / fixas separado das unidades externas no painel operacional.',
  })
  @Omitivel()
  @IsBoolean()
  painelPatioInternoAtivo?: boolean;

  @ApiPropertyOptional({ example: 'Caçamba' })
  @Omitivel()
  @IsString()
  @Length(2, 60)
  nomeRecipiente?: string;

  @ApiPropertyOptional({ example: ['R', 'P'] })
  @Omitivel()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(/^[A-Z0-9]{1,6}$/, { each: true, message: 'Prefixos devem ter de 1 a 6 letras maiúsculas ou dígitos.' })
  prefixosCacamba?: string[];

  @ApiPropertyOptional({ example: 4 })
  @Omitivel()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(50)
  toleranciaPesoPercent?: number;

  @ApiPropertyOptional({ example: 15 })
  @Omitivel()
  @IsInt()
  @Min(1)
  @Max(365)
  diasCacambaParada?: number;
}

export class ApelidosMotoristaDto {
  @ApiProperty({ example: ['Baixinho'], description: 'Substitui a lista; vazia apaga os apelidos' })
  @IsArray()
  @ArrayMaxSize(10)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value.map((v: unknown) => (typeof v === 'string' ? v.trim() : v)) : value,
  )
  @Matches(/^[\p{L}\d][\p{L}\d .'-]{1,39}$/u, {
    each: true,
    message: 'Cada apelido deve ter de 2 a 40 letras ou números.',
  })
  apelidos!: string[];
}

export class AlterarComparacaoPesoDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  ativa!: boolean;

  @ApiProperty({ example: 'Operação temporariamente sem balança calibrada' })
  @IsString()
  @MinLength(5, { message: 'Informe um motivo com pelo menos 5 caracteres.' })
  @MaxLength(300)
  motivo!: string;
}
