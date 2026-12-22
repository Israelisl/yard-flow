import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import { Omitivel } from '../../../common/decorators/omitivel.decorator';
import { NomeDeCadastro } from '../../../common/cadastro/nome';
import { TIPOS_PARCEIRO } from './listar-subcontratadas.query';

export class CriarSubcontratadaDto {
  @NomeDeCadastro('Nome da unidade externa ou parceiro')
  nome!: string;

  @ApiPropertyOptional({ enum: TIPOS_PARCEIRO, default: 'UNIDADE_EXTERNA' })
  @Omitivel()
  @IsIn(TIPOS_PARCEIRO, { message: 'tipoParceiro inválido' })
  tipoParceiro?: (typeof TIPOS_PARCEIRO)[number];
}

export class AtualizarSubcontratadaDto {
  @NomeDeCadastro('Novo nome da unidade externa ou parceiro', true)
  nome?: string;

  @ApiPropertyOptional({ enum: TIPOS_PARCEIRO })
  @Omitivel()
  @IsIn(TIPOS_PARCEIRO, { message: 'tipoParceiro inválido' })
  tipoParceiro?: (typeof TIPOS_PARCEIRO)[number];

  @ApiPropertyOptional({ description: 'Ativa ou desativa a unidade externa' })
  @Omitivel()
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
