import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Max, Min, ValidateIf } from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';
import { NomeDeCadastro } from '../../../common/cadastro/nome';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';
import { INT4_MAX } from '../../../common/dto/id-param.dto';

export class CriarMaterialDto {
  @NomeDeCadastro('Nome do material')
  nome!: string;

  @IdObrigatorio('Id da compradora vinculada')
  compradoraId!: number;

  @ApiPropertyOptional({ description: 'Permite uso em caçambas poliguindaste', default: true })
  @Omitivel()
  @IsBoolean({ message: 'permitePoli deve ser true ou false' })
  permitePoli?: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Id do material usado na coleta (opcional)' })
  @IsOptional()
  @ValidateIf((_, valor) => valor !== null)
  @IsInt({ message: 'materialNaColetaId deve ser um número inteiro' })
  @Min(1, { message: 'materialNaColetaId deve ser maior que zero' })
  @Max(INT4_MAX, { message: 'materialNaColetaId fora do intervalo permitido' })
  materialNaColetaId?: number | null;
}

export class AtualizarMaterialDto {
  @NomeDeCadastro('Novo nome do material', true)
  nome?: string;

  @Omitivel()
  @IdOpcionalNoCorpo('Novo id da compradora vinculada')
  compradoraId?: number;

  @ApiPropertyOptional({ description: 'Permite uso em caçambas poliguindaste' })
  @Omitivel()
  @IsBoolean({ message: 'permitePoli deve ser true ou false' })
  permitePoli?: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Id do material usado na coleta (null limpa)' })
  @IsOptional()
  @ValidateIf((_, valor) => valor !== null)
  @IsInt({ message: 'materialNaColetaId deve ser um número inteiro' })
  @Min(1, { message: 'materialNaColetaId deve ser maior que zero' })
  @Max(INT4_MAX, { message: 'materialNaColetaId fora do intervalo permitido' })
  materialNaColetaId?: number | null;

  @ApiPropertyOptional({ description: 'Ativa ou desativa o material' })
  @Omitivel()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
