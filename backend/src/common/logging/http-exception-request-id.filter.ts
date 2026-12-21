import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { obterRequestIdAtual } from './request-context';
import { formatarLogEstruturado } from './sanitizador-log';

/**
 * Preserva o formato de erro HTTP do NestJS e inclui requestId na resposta
 * para correlação de suporte, sem expor stack trace nem dados sensíveis.
 */
@Catch()
export class HttpExceptionRequestIdFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpErro');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = obterRequestIdAtual();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const resposta = exception.getResponse();
      const corpo =
        typeof resposta === 'string'
          ? { statusCode: status, message: resposta }
          : ({ ...(resposta as Record<string, unknown>) } as Record<string, unknown>);

      if (requestId) {
        corpo.requestId = requestId;
      }
      res.status(status).json(corpo);
      return;
    }

    const mensagemErro = exception instanceof Error ? exception.message : 'Erro interno não tratado';
    this.logger.error(
      formatarLogEstruturado('error', 'http.erro_interno', {
        metodo: req.method,
        rota: req.path,
        erro: mensagemErro,
      }),
    );

    const corpoInterno: Record<string, unknown> = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Erro interno no servidor.',
    };
    if (requestId) {
      corpoInterno.requestId = requestId;
    }
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(corpoInterno);
  }
}
