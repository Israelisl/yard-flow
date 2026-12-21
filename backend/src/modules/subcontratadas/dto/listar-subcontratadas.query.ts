import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export const TIPOS_PARCEIRO = ['SUBCONTRATADA', 'CLIENTE', 'UNIDADE_EXTERNA', 'OPERACAO_EXTERNA'] as const;

export class ListarSubcontratadasQuery {
  @ApiPropertyOptional({
    description: 'true lista só as ativas, false só as inativas; sem o parâmetro lista todas',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;

  @ApiPropertyOptional({ enum: TIPOS_PARCEIRO, description: 'Classificação opcional do parceiro (apenas filtro)' })
  @IsOptional()
  @IsIn(TIPOS_PARCEIRO)
  tipoParceiro?: (typeof TIPOS_PARCEIRO)[number];
}
