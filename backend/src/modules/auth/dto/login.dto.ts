import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'israel@exemplo.com' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'e-mail inválido' })
  @MaxLength(150)
  email: string;

  @ApiProperty({ example: 'sua-senha' })
  @IsString()
  @IsNotEmpty({ message: 'informe a senha' })
  @MaxLength(200)
  senha: string;
}
