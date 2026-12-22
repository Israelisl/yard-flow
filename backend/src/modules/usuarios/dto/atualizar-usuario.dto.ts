import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, ValidateIf } from 'class-validator';
import { PERFIS_CRIADOS_PELO_ADMIN, type PerfilCriadoPeloAdmin } from './criar-usuario.dto';

export class AtualizarUsuarioDto {
  @ApiPropertyOptional({ enum: PERFIS_CRIADOS_PELO_ADMIN })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsIn(PERFIS_CRIADOS_PELO_ADMIN, { message: 'perfil deve ser CONTROLE, LOGISTICA ou AUDITOR' })
  perfil?: PerfilCriadoPeloAdmin;

  @ApiPropertyOptional({ description: 'false impede o login e encerra as sessões abertas' })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
