import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { aparar } from '../../../common/dto/entrada';

export const PERFIS_CRIADOS_PELO_ADMIN = ['CONTROLE', 'LOGISTICA', 'AUDITOR'] as const;
export type PerfilCriadoPeloAdmin = (typeof PERFIS_CRIADOS_PELO_ADMIN)[number];

export class CriarUsuarioDto {
  @ApiProperty({ example: 'Operador Pátio' })
  @Transform(aparar)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nome!: string;

  @ApiProperty({ example: 'operador@empresa.exemplo' })
  @IsEmail()
  @MaxLength(150)
  email!: string;

  @ApiProperty({ enum: PERFIS_CRIADOS_PELO_ADMIN, example: 'LOGISTICA' })
  @IsIn(PERFIS_CRIADOS_PELO_ADMIN, {
    message: 'Apenas os perfis CONTROLE, LOGISTICA e AUDITOR podem ser criados pelo admin da empresa.',
  })
  perfil!: PerfilCriadoPeloAdmin;
}
