import { ApiProperty } from '@nestjs/swagger';
import { statusProgramacaoEnum } from '../../../db/schema';

class ResumoIdNomeDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Compradora A' })
  nome: string;
}

class CacambaProgramadaDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'R020' })
  numero: string;

  @ApiProperty({ example: 'CHEIA_P_VENDA' })
  statusCarga: string;
}

export class ProgramacaoResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: '2026-12-20' })
  dataPrevista: string;

  @ApiProperty({ enum: statusProgramacaoEnum.enumValues, example: 'AGENDADA' })
  status: string;

  @ApiProperty({ type: CacambaProgramadaDto })
  cacamba: CacambaProgramadaDto;

  @ApiProperty({ type: ResumoIdNomeDto })
  compradora: ResumoIdNomeDto;

  @ApiProperty({ type: ResumoIdNomeDto, nullable: true })
  material: ResumoIdNomeDto | null;

  @ApiProperty({ type: ResumoIdNomeDto, nullable: true })
  local: ResumoIdNomeDto | null;

  @ApiProperty({ type: ResumoIdNomeDto })
  criadoPor: ResumoIdNomeDto;

  @ApiProperty({ example: null, nullable: true })
  observacao: string | null;

  @ApiProperty({ example: null, nullable: true })
  concluidaPorMovimentacaoId: string | null;

  @ApiProperty()
  criadoEm: Date;
}
