import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class CodigoTotpDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Informe o código de 6 dígitos do autenticador.' })
  codigo!: string;
}

export class RecuperarMfaDto {
  @ApiProperty({ example: 'ABCD-1234-EF56-7890-ABCD' })
  @IsString()
  @Length(8, 32)
  codigoRecuperacao!: string;
}

export class ReautenticarDto {
  @ApiProperty({ minLength: 1, maxLength: 72 })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  senha!: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Informe o código de 6 dígitos do autenticador.' })
  codigoTotp?: string;
}
