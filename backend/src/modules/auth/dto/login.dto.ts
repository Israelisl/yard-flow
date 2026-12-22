import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class EsqueciSenhaDto {
  @ApiProperty({ example: 'demo' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @IsNotEmpty({ message: 'informe o código da empresa' })
  @MaxLength(50)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'código da empresa deve conter apenas letras minúsculas, números e hífen',
  })
  codigoEmpresa: string;

  @ApiProperty({ example: 'israel@exemplo.com' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'e-mail inválido' })
  @MaxLength(150)
  email: string;
}

export class LoginDto extends EsqueciSenhaDto {
  @ApiProperty({ example: 'sua-senha' })
  @IsString()
  @IsNotEmpty({ message: 'informe a senha' })
  @MaxLength(200)
  senha: string;

  @ApiPropertyOptional({ description: 'Valor de `dispositivo` devolvido no último login deste navegador' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  dispositivo?: string;
}
