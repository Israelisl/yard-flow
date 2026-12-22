import { ApiProperty } from '@nestjs/swagger';

export class UsuarioResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() nome: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: ['ADMIN', 'CONTROLE', 'LOGISTICA', 'AUDITOR'] }) perfil: string;
  @ApiProperty({ required: false, description: 'Nome da empresa, só em /auth/me' }) empresa?: string;
  @ApiProperty({ required: false }) trocaSenhaObrigatoria?: boolean;
  @ApiProperty({ required: false }) mfaAtivo?: boolean;
  @ApiProperty({ required: false }) mfaPendente?: boolean;
}

export class LoginResponseDto {
  @ApiProperty({ description: 'Envie em todas as chamadas: Authorization: Bearer <token>' })
  accessToken: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType: string;

  @ApiProperty({ description: 'Quando o token expira (ISO 8601)' })
  expiraEm: string;

  @ApiProperty({ type: UsuarioResponseDto })
  usuario: UsuarioResponseDto;

  @ApiProperty({ required: false, description: 'Só no login: guarde e reenvie no próximo, não dá acesso sozinho' })
  dispositivo?: string;
}
