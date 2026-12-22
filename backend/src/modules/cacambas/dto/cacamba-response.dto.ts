import { ApiProperty } from '@nestjs/swagger';
import { perfilUsoEnum, statusCargaEnum, tipoRecipienteEnum } from '../../../db/schema';

class ItemResumoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Pátio Vazias' })
  nome: string;
}

export class CacambaResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'RE48' })
  numero: string;

  @ApiProperty({ enum: tipoRecipienteEnum.enumValues, example: 'ROLL_ON_ECOLOGICA' })
  tipoRecipiente: string;

  @ApiProperty({ enum: perfilUsoEnum.enumValues, example: 'GIRO_SUBCONTRATADA' })
  perfilUso: string;

  @ApiProperty({ example: '2430.00', description: 'Tara em kg, como texto para não perder precisão' })
  taraPadraoKg: string;

  @ApiProperty({ enum: statusCargaEnum.enumValues, example: 'EM_ENCHIMENTO' })
  statusCarga: string;

  @ApiProperty({
    example: false,
    description: 'Cheia com divergência de peso acima da tolerância; fica bloqueada até a NF ser corrigida',
  })
  bloqueada: boolean;

  @ApiProperty({ example: false, description: 'Coletada cuja última venda não estornada ainda está sem NF' })
  nfPendente: boolean;

  @ApiProperty({ type: ItemResumoDto })
  proprietario: ItemResumoDto;

  @ApiProperty({
    type: ItemResumoDto,
    nullable: true,
    description: 'Hangar onde está; nulo se estiver em subcontratada',
  })
  local: ItemResumoDto | null;

  @ApiProperty({
    type: ItemResumoDto,
    nullable: true,
    description: 'Subcontratada onde está; nulo se estiver em hangar',
  })
  subcontratada: ItemResumoDto | null;

  @ApiProperty({ type: ItemResumoDto, nullable: true, description: 'Material que está na caçamba agora' })
  materialAtual: ItemResumoDto | null;

  @ApiProperty({ type: ItemResumoDto, nullable: true, description: 'Material sugerido no retorno da subcontratada' })
  materialPadrao: ItemResumoDto | null;

  @ApiProperty({ example: '2026-10-26T15:00:00.000Z' })
  dataAtualizacao: Date;
}
