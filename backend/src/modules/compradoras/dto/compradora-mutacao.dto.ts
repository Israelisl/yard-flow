import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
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

  @IdOpcionalNoCorpo('Novo id da transportadora vinculada')
  transportadoraId?: number;

  @ApiPropertyOptional({ description: 'Ativa ou desativa a compradora' })
  @IsOptional()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
