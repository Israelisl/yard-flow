import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';
import { aparar, TEM_FUSO } from '../../../common/dto/entrada';

export class MovimentacaoInternaDto {
  @IdObrigatorio('Id da caçamba que está mudando de local no pátio')
  cacambaId: number;

  @IdObrigatorio('Id do local de destino no pátio')
  localDestinoId: number;

  @IdOpcionalNoCorpo('Id do material (obrigatório quando caçamba vazia vai para baia de fixas no pátio)')
  materialId?: number;

  @ApiPropertyOptional({ example: 'José da Silva', maxLength: 100 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(100, { message: 'motorista deve ter no máximo 100 caracteres' })
  motorista?: string;

  @ApiPropertyOptional({
    example: '2026-11-02T08:30:00-03:00',
    description:
      'Quando a movimentação interna aconteceu, com fuso (Z ou -03:00). Se não for informado, vale o momento do lançamento',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'dataHora deve estar no formato ISO 8601' })
  @Matches(TEM_FUSO, { message: 'dataHora deve incluir o fuso horário (ex.: Z ou -03:00)' })
  dataHora?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'observacao deve ter no máximo 1000 caracteres' })
  observacao?: string;
}
