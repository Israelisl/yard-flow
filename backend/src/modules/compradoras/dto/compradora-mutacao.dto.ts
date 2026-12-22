import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';
import { NomeDeCadastro } from '../../../common/cadastro/nome';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';

export class CriarCompradoraDto {
  @NomeDeCadastro('Nome da compradora')
  nome!: string;

  @IdObrigatorio('Id da transportadora vinculada')
  transportadoraId!: number;
}

export class AtualizarCompradoraDto {
  @NomeDeCadastro('Novo nome da compradora', true)
  nome?: string;

  @Omitivel()
  @IdOpcionalNoCorpo('Novo id da transportadora vinculada')
  transportadoraId?: number;

  @ApiPropertyOptional({ description: 'Ativa ou desativa a compradora' })
  @Omitivel()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
