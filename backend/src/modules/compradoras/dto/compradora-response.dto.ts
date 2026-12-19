import { ApiProperty } from '@nestjs/swagger';

class TransportadoraResumoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Transportadora A' })
  nome: string;
}

class MaterialResumoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Material 1' })
  nome: string;

  @ApiProperty({ example: true })
  ativo: boolean;
}

export class CompradoraResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Compradora A' })
  nome: string;

  @ApiProperty({ example: true })
  ativo: boolean;

  @ApiProperty({ type: TransportadoraResumoDto })
  transportadora: TransportadoraResumoDto;

  @ApiProperty({ type: MaterialResumoDto, isArray: true })
  materiais: MaterialResumoDto[];
}
