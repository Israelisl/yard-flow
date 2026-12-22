import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';
import { NomeDeCadastro } from '../../../common/cadastro/nome';

export class CriarTransportadoraDto {
  @NomeDeCadastro('Nome da transportadora')
  nome!: string;
}

export class AtualizarTransportadoraDto {
  @NomeDeCadastro('Novo nome da transportadora', true)
  nome?: string;

  @ApiPropertyOptional({ description: 'Ativa ou desativa a transportadora' })
  @Omitivel()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
