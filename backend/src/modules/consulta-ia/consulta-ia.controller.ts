import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ConsultaIaService } from './consulta-ia.service';
import { PerguntaConsultaDto } from './dto/pergunta-consulta.dto';

@ApiTags('consulta-ia')
@Throttle({ default: { limit: 15, ttl: 60_000 } })
@Controller('consulta-ia')
export class ConsultaIaController {
  constructor(private readonly service: ConsultaIaService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Responde perguntas operacionais em português usando apenas consultas fechadas somente leitura',
    description:
      'Nunca gera SQL livre, não tem ferramentas de escrita nem acesso à tabela de usuários. ' +
      'Aplica rate limit estrito (15/min) e recusa payloads de prompt injection.',
  })
  @ApiOkResponse({ description: 'Resposta baseada nos dados reais consultados' })
  @ApiBadRequestResponse({ description: 'Pergunta ausente, curta/longa demais ou campo desconhecido' })
  perguntar(@Body() dto: PerguntaConsultaDto) {
    return this.service.responder(dto.pergunta);
  }
}
