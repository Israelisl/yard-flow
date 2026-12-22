import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { UsuarioAutenticado } from '../../modules/auth/auth.types';
import { obterRequestIdAtual } from './request-context';
import { formatarLogEstruturado } from './sanitizador-log';

function descreverCausa(exception: unknown) {
  const causa = (exception as { cause?: { code?: string; constraint?: string; message?: string } } | null)?.cause;
  return causa ? { codigo: causa.code, restricao: causa.constraint, mensagem: causa.message } : undefined;
}

function origemNaPilha(exception: unknown) {
  if (!(exception instanceof Error)) return undefined;
  return exception.stack
    ?.split('\n')
    .filter((linha) => linha.trimStart().startsWith('at '))
    .slice(0, 4);
}

/**
 * Preserva o formato de erro HTTP do NestJS e inclui requestId na resposta
 * para correlação de suporte, sem expor stack trace nem dados sensíveis.
 */
@Catch()
export class HttpExceptionRequestIdFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpErro');

  /** Login recusado, acesso negado, validação e limite de taxa só viram alerta se deixarem linha no log. */
  private registrarRecusa(req: Request, status: number, detalhes: Record<string, unknown> = {}) {
    const usuario = (req as Request & { user?: UsuarioAutenticado }).user;
    const nivel = status >= 500 ? 'error' : 'warn';
    this.logger[nivel](
      formatarLogEstruturado(nivel, 'http.recusado', {
        status,
        metodo: req.method,
        rota: req.path,
        ip: req.ip,
        ...(usuario ? { usuarioId: usuario.id, tenantId: usuario.tenantId, perfil: usuario.perfil } : {}),
        ...detalhes,
      }),
    );
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = obterRequestIdAtual();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const resposta = exception.getResponse();
      const { codigo, message } =
        typeof resposta === 'string' ? ({} as Record<string, unknown>) : (resposta as Record<string, unknown>);
      // as mensagens de validação citam o campo, não o valor enviado
      this.registrarRecusa(req, status, { codigo, ...(status === 400 ? { motivo: message } : {}) });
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

    // erros do body-parser (corpo grande ou malformado) não são HttpException, mas são culpa da requisição
    const statusCliente = (exception as { status?: unknown } | null)?.status;
    if (typeof statusCliente === 'number' && statusCliente >= 400 && statusCliente < 500) {
      this.registrarRecusa(req, statusCliente);
      res.status(statusCliente).json({
        statusCode: statusCliente,
        message: statusCliente === 413 ? 'Corpo da requisição muito grande.' : 'Requisição inválida.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }

    // o Drizzle anexa os valores da consulta (nomes, e-mails, hashes): no log fica só o SQL
    const mensagemErro =
      exception instanceof Error ? exception.message.replace(/\nparams:[\s\S]*/, '') : 'Erro interno não tratado';
    this.logger.error(
      formatarLogEstruturado('error', 'http.erro_interno', {
        metodo: req.method,
        rota: req.path,
        erro: mensagemErro,
        // a mensagem do Drizzle é só o SQL; o motivo real vem na causa
        causa: descreverCausa(exception),
        origem: origemNaPilha(exception),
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
