import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { NomeDeCadastro } from '../../../common/cadastro/nome';

export class CriarTransportadoraDto {
  @NomeDeCadastro('Nome da transportadora')
  nome!: string;
}

export class AtualizarTransportadoraDto {
  @NomeDeCadastro('Novo nome da transportadora', true)
  nome?: string;

  @ApiPropertyOptional({ description: 'Ativa ou desativa a transportadora' })
  @IsOptional()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
