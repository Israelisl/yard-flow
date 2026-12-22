import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PERFIS_CRIADOS_PELO_ADMIN, type PerfilCriadoPeloAdmin } from './criar-usuario.dto';

// sem virar undefined como em `aparar`: nome só com espaços tem de ser recusado, não ignorado
const semEspacosNasPontas = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AtualizarUsuarioDto {
  @ApiPropertyOptional({ example: 'Operador Pátio' })
  @Transform(semEspacosNasPontas)
  @ValidateIf((_, valor) => valor !== undefined)
  @IsString()
  @MinLength(2, { message: 'nome deve ter pelo menos 2 caracteres' })
  @MaxLength(100)
  nome?: string;

  @ApiPropertyOptional({ example: 'operador@empresa.exemplo' })
  @Transform(semEspacosNasPontas)
  @ValidateIf((_, valor) => valor !== undefined)
  @IsEmail({}, { message: 'informe um e-mail válido' })
  @MaxLength(150)
  email?: string;

  @ApiPropertyOptional({ enum: PERFIS_CRIADOS_PELO_ADMIN })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsIn(PERFIS_CRIADOS_PELO_ADMIN, { message: 'perfil deve ser CONTROLE, LOGISTICA ou AUDITOR' })
  perfil?: PerfilCriadoPeloAdmin;

  @ApiPropertyOptional({ description: 'false impede o login e encerra as sessões abertas' })
  @ValidateIf((_, valor) => valor !== undefined)
  @IsBoolean({ message: 'ativo deve ser true ou false' })
  ativo?: boolean;
}
