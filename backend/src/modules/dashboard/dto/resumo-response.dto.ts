import { ApiProperty } from '@nestjs/swagger';
import { funcaoLocalEnum } from '../../../db/schema';

class PorStatusDto {
  @ApiProperty({ example: 14 })
  VAZIA: number;

  @ApiProperty({ example: 54 })
  EM_ENCHIMENTO: number;

  @ApiProperty({ example: 6 })
  CHEIA_P_VENDA: number;

  @ApiProperty({ example: 33 })
  COLETADA: number;
}

class ItemQuantidadeDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Pátio Vazias' })
  nome: string;

  @ApiProperty({ example: 14 })
  quantidade: number;
}

class LocalQuantidadeDto extends ItemQuantidadeDto {
  @ApiProperty({ enum: funcaoLocalEnum.enumValues, example: 'VAZIAS_GIRO' })
  funcao: string;
}

class SubcontratadasDto {
  @ApiProperty({ example: 43, description: 'Total de caçambas fora, em todas as subcontratadas' })
  total: number;

  @ApiProperty({ type: ItemQuantidadeDto, isArray: true, description: 'Da que tem mais caçambas para a que tem menos' })
  itens: ItemQuantidadeDto[];
}

class MaterialQuantidadeDto {
  @ApiProperty({ example: 1, nullable: true, description: 'Nulo = caçambas cheias sem material informado' })
  materialId: number | null;

  @ApiProperty({ example: 'Cavaco de Alumínio' })
  material: string;

  @ApiProperty({ example: 5 })
  quantidade: number;
}

export class ResumoResponseDto {
  @ApiProperty({ example: 107 })
  total: number;

  @ApiProperty({ example: 2, description: 'Caçambas bloqueadas por divergência de peso na NF' })
  bloqueadas: number;

  @ApiProperty({ example: true })
  comparacaoPesoAtiva: boolean;

  @ApiProperty({ example: false })
  painelPatioInternoAtivo: boolean;

  @ApiProperty({ example: 43, description: 'Caçambas em enchimento em unidades externas' })
  emUnidadesExternas: number;

  @ApiProperty({ example: 11, description: 'Caçambas em enchimento em baias fixas do pátio interno' })
  emPatioInternoFixas: number;

  @ApiProperty({ type: PorStatusDto })
  porStatus: PorStatusDto;

  @ApiProperty({ type: LocalQuantidadeDto, isArray: true, description: 'Hangares e Fora de Operação' })
  porLocal: LocalQuantidadeDto[];

  @ApiProperty({ type: SubcontratadasDto })
  subcontratadas: SubcontratadasDto;

  @ApiProperty({ type: MaterialQuantidadeDto, isArray: true, description: 'Estoque cheio para venda, por material' })
  cheiasParaVendaPorMaterial: MaterialQuantidadeDto[];

  @ApiProperty({ type: ItemQuantidadeDto, isArray: true })
  porProprietario: ItemQuantidadeDto[];
}
