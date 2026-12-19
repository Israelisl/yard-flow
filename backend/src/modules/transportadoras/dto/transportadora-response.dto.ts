import { ApiProperty } from '@nestjs/swagger';

export class TransportadoraResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Transportadora A' })
  nome: string;

  @ApiProperty({ example: true })
  ativo: boolean;
}
