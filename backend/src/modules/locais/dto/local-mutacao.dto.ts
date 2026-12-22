import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';
import { NomeDeCadastro } from '../../../common/cadastro/nome';
import { funcaoLocalEnum } from '../../../db/schema';

const FUNCOES_LOCAL = funcaoLocalEnum.enumValues;

export class CriarLocalDto {
  @NomeDeCadastro('Nome do local de pátio')
  nome!: string;

  @ApiProperty({ enum: FUNCOES_LOCAL, description: 'Função operacional do local' })
  @IsIn(FUNCOES_LOCAL, { message: 'funcao inválida' })
  funcao!: (typeof FUNCOES_LOCAL)[number];
}

export class AtualizarLocalDto {
  @NomeDeCadastro('Novo nome do local', true)
  nome?: string;

  @ApiPropertyOptional({ enum: FUNCOES_LOCAL, description: 'Nova função operacional do local' })
  @Omitivel()
  @IsIn(FUNCOES_LOCAL, { message: 'funcao inválida' })
  funcao?: (typeof FUNCOES_LOCAL)[number];

  @ApiPropertyOptional({ description: 'Ativa ou desativa o local' })
  @Omitivel()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
