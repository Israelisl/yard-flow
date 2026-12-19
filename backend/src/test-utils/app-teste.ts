import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { configurarApp } from '../app.setup';

export async function criarAppDeTeste(urlDoBanco: string) {
  process.env.DATABASE_URL = urlDoBanco;
  process.env.JWT_SECRET = 'segredo-somente-para-testes-0123456789-abcdefghij';
  process.env.JWT_EXPIRES_IN = '1h';

  const { AppModule } = await import('../app.module.js');
  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = modulo.createNestApplication();
  configurarApp(app);

  if (app.get(ConfigService).get('DATABASE_URL') !== urlDoBanco) {
    throw new Error('A API de teste não está usando o banco de testes.');
  }

  await app.listen(0, '127.0.0.1');
  return { app, base: await app.getUrl() };
}
