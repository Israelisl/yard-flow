import { ApiProperty } from '@nestjs/swagger';

export class SubcontratadaResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Unidade Externa Exemplo' })
  nome: string;

  @ApiProperty({ example: 'UNIDADE_EXTERNA' })
  tipoParceiro: string;

  @ApiProperty({ example: true })
  ativo: boolean;
}
