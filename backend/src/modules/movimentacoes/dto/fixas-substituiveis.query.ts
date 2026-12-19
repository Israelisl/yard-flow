import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { INT4_MAX } from '../../../common/dto/id-param.dto';

export class FixasSubstituiveisQuery {
  @ApiProperty({ description: 'Id da caçamba coletada que voltou da compradora', minimum: 1, maximum: INT4_MAX })
  @Type(() => Number)
  @IsInt({ message: 'cacambaId deve ser um número inteiro' })
  @Min(1, { message: 'cacambaId deve ser maior que zero' })
  @Max(INT4_MAX, { message: 'cacambaId fora do intervalo permitido' })
  cacambaId: number;
}
