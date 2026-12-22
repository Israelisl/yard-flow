import { ApiProperty } from '@nestjs/swagger';

export class MaterialResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Material 1' })
  nome: string;

  @ApiProperty({ example: true })
  ativo: boolean;

  @ApiProperty({ example: 1 })
  compradoraId: number;

  @ApiProperty({ example: 'Compradora 1' })
  compradora: string;

  @ApiProperty({ example: true })
  permitePoli: boolean;

  @ApiProperty({ example: null, nullable: true })
  materialNaColetaId: number | null;
}
