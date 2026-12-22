import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IdOpcional } from '../../../common/decorators/id-opcional.decorator';
import { PaginacaoQuery } from '../../../common/dto/paginacao.query';
import { perfilUsoEnum, statusCargaEnum, tipoRecipienteEnum } from '../../../db/schema';

const paraBooleano = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class ListarCacambasQuery {
  @ApiPropertyOptional({ enum: statusCargaEnum.enumValues })
  @IsOptional()
  @IsIn(statusCargaEnum.enumValues, { message: 'statusCarga inválido' })
  statusCarga?: (typeof statusCargaEnum.enumValues)[number];

  @ApiPropertyOptional({ enum: perfilUsoEnum.enumValues })
  @IsOptional()
  @IsIn(perfilUsoEnum.enumValues, { message: 'perfilUso inválido' })
  perfilUso?: (typeof perfilUsoEnum.enumValues)[number];

  @ApiPropertyOptional({ enum: tipoRecipienteEnum.enumValues })
  @IsOptional()
  @IsIn(tipoRecipienteEnum.enumValues, { message: 'tipoRecipiente inválido' })
  tipoRecipiente?: (typeof tipoRecipienteEnum.enumValues)[number];

  @IdOpcional('Id da transportadora proprietária')
  proprietarioId?: number;

  @IdOpcional('Id do local (hangar) onde a caçamba está')
  localId?: number;

  @IdOpcional('Id da subcontratada onde a caçamba está')
  subcontratadaId?: number;

  @ApiPropertyOptional({
    enum: ['PATIO', 'UNIDADE_EXTERNA'],
    description: 'PATIO filtra caçambas em locais do pátio; UNIDADE_EXTERNA filtra em unidades externas',
  })
  @IsOptional()
  @IsIn(['PATIO', 'UNIDADE_EXTERNA'], { message: 'onde inválido' })
  onde?: 'PATIO' | 'UNIDADE_EXTERNA';

  @IdOpcional('Id do material atual')
  materialId?: number;

  @ApiPropertyOptional({ description: 'true lista só as sem material; false só as com material' })
  @IsOptional()
  @Transform(paraBooleano)
  @IsBoolean({ message: 'semMaterial deve ser true ou false' })
  semMaterial?: boolean;

  @ApiPropertyOptional({ description: 'true lista só as bloqueadas por divergência de NF; false só as liberadas' })
  @IsOptional()
  @Transform(paraBooleano)
  @IsBoolean({ message: 'bloqueada deve ser true ou false' })
  bloqueada?: boolean;

  @ApiPropertyOptional({ description: 'true lista só as coletadas cuja venda está sem NF; false só as demais' })
  @IsOptional()
  @Transform(paraBooleano)
  @IsBoolean({ message: 'nfPendente deve ser true ou false' })
  nfPendente?: boolean;

  @ApiPropertyOptional({ description: 'Parte do número da caçamba (ex.: RE1)' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: 'busca deve ter no máximo 50 caracteres' })
  busca?: string;
}

/** A exportação usa só os filtros: planilha paginada sairia cortada. */
export class ListarCacambasPaginadasQuery extends IntersectionType(ListarCacambasQuery, PaginacaoQuery) {}
