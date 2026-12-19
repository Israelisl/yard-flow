import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, IsUUID, Length, Matches } from 'class-validator';
import { aparar } from '../../../common/dto/entrada';

export class MovimentacaoIdParamDto {
  @ApiProperty({ example: '0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55', description: 'UUID da movimentação' })
  @IsUUID('all', { message: 'id deve ser um UUID válido' })
  id: string;
}

export class PreencherNfVendaDto {
  @ApiProperty({
    example: '98765',
    maxLength: 50,
    description: 'Número da nota fiscal da venda (preenche uma VENDA_COLETA com NF pendente)',
  })
  @Transform(aparar)
  @IsString({ message: 'numeroNf deve ser um texto' })
  @Length(1, 50, { message: 'numeroNf deve ter de 1 a 50 caracteres' })
  @Matches(/^[\p{L}\p{N}./\-\s]+$/u, { message: 'numeroNf contém caracteres inválidos' })
  numeroNf: string;
}
