import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class TrocarSenhaDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'informe a senha atual' })
  @MaxLength(200)
  senhaAtual: string;

  @ApiProperty({ description: 'Mínimo de 12 caracteres' })
  @IsString()
  @IsNotEmpty({ message: 'informe a nova senha' })
  @MaxLength(200)
  novaSenha: string;
}
