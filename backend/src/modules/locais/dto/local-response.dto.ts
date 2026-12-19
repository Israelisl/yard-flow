import { ApiProperty } from '@nestjs/swagger';

export class LocalResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Hangar 10 Fixas' })
  nome: string;

  @ApiProperty({
    enum: ['VAZIAS_GIRO', 'FIXAS', 'CHEIAS_VENDA', 'MISTO', 'FORA_OPERACAO'],
    example: 'FIXAS',
  })
  funcao: string;

  @ApiProperty({ example: true })
  ativo: boolean;
}
