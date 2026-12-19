import { ApiProperty } from '@nestjs/swagger';

export class EstoqueMaterialDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Vazio quando a caçamba está sem material informado' })
  materialId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Cavaco de Alumínio' })
  material: string | null;

  @ApiProperty({ example: 3 })
  quantidade: number;

  @ApiProperty({ type: [String], example: ['RE48', 'RE52', 'RE111'] })
  cacambas: string[];
}

export class EstoqueSubcontratadaDto {
  @ApiProperty() id: number;
  @ApiProperty({ example: 'Subcontratada Exemplo A' }) nome: string;
  @ApiProperty({ example: 5 }) total: number;
  @ApiProperty({ type: [EstoqueMaterialDto] }) materiais: EstoqueMaterialDto[];
}

export class EstoqueSubcontratadasResponseDto {
  @ApiProperty({ description: 'Total de caçambas fora, em subcontratadas' })
  total: number;

  @ApiProperty({ type: [EstoqueSubcontratadaDto], description: 'Só as subcontratadas que têm caçamba' })
  subcontratadas: EstoqueSubcontratadaDto[];
}
