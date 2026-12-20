import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { aparar } from '../../../common/dto/entrada';

export class PerguntaConsultaDto {
  @ApiProperty({
    example: 'Quais caçambas estão bloqueadas por divergência de NF?',
    minLength: 5,
    maxLength: 300,
    description: 'Pergunta em português sobre o estado atual do pátio, estoque externo ou histórico (somente leitura)',
  })
  @Transform(aparar)
  @IsString({ message: 'pergunta deve ser um texto' })
  @Length(5, 300, { message: 'pergunta deve ter de 5 a 300 caracteres' })
  pergunta: string;
}
