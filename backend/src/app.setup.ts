import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { HttpExceptionRequestIdFilter } from './common/logging/http-exception-request-id.filter';
import { middlewareRequestId } from './common/logging/request-context';
import { SanitizarUnicodePipe } from './common/pipes/sanitizar-unicode.pipe';

export const LIMITE_CORPO_HTTP = '100kb';

const CHAVES_DE_PROTOTIPO = new Set(['__proto__', 'constructor', 'prototype']);

/** O class-transformer descarta essas chaves sem avisar; os outros campos desconhecidos já recebem 400. */
function recusarChaveDePrototipo(chave: string, valor: unknown): unknown {
  if (CHAVES_DE_PROTOTIPO.has(chave)) throw new SyntaxError('Chave não permitida no corpo');
  return valor;
}

export function parseCorsOrigins(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item !== '*');
}

export function deveHabilitarSwagger(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === 'production') return false;
  return env.SWAGGER_ENABLED !== 'false';
}

export function configurarApp(app: INestApplication, env: NodeJS.ProcessEnv = process.env) {
  const expressApp = app as NestExpressApplication;
  const trustProxy = Number.parseInt(env.TRUST_PROXY ?? '0', 10);
  if (Number.isInteger(trustProxy) && trustProxy > 0) {
    expressApp.set('trust proxy', trustProxy);
  }

  app.use(middlewareRequestId);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
    }),
  );

  expressApp.useBodyParser('json', { limit: LIMITE_CORPO_HTTP, reviver: recusarChaveDePrototipo });
  expressApp.useBodyParser('urlencoded', { extended: true, limit: LIMITE_CORPO_HTTP });

  const origensPermitidas = parseCorsOrigins(env.CORS_ORIGINS);
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return cb(null, true);
      cb(null, origensPermitidas.includes(origin));
    },
    credentials: true,
  });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpExceptionRequestIdFilter());
  app.useGlobalPipes(
    new SanitizarUnicodePipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
}

export function configurarSwagger(app: INestApplication, env: NodeJS.ProcessEnv = process.env) {
  if (!deveHabilitarSwagger(env)) return;

  const config = new DocumentBuilder()
    .setTitle('Yard Flow API')
    .setDescription('Controle de caçambas, movimentações, pesagem e vendas')
    .setVersion('1.0')
    .addBearerAuth()
    .addSecurityRequirements('bearer')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config), {
    swaggerOptions: { persistAuthorization: true },
  });
}
