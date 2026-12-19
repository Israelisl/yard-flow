import { ApiProperty } from '@nestjs/swagger';

export class SubcontratadaResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Subcontratada Exemplo B' })
  nome: string;

  @ApiProperty({ example: true })
  ativo: boolean;
}
