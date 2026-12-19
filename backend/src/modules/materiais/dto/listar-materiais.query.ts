import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { INT4_MAX } from '../../../common/dto/id-param.dto';

export class ListarMateriaisQuery {
  @ApiPropertyOptional({
    description: 'true lista só os ativos, false só os inativos; sem o parâmetro lista todos',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;

  @ApiPropertyOptional({ description: 'Filtra pelos materiais de uma compradora' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'compradoraId deve ser um número inteiro' })
  @Min(1, { message: 'compradoraId deve ser maior que zero' })
  @Max(INT4_MAX, { message: 'compradoraId fora do intervalo permitido' })
  compradoraId?: number;
}
