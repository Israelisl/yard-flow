import '@nestjs/common'; // carrega reflect-metadata, usado pelos decorators de validação
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation';

const minimo = { DATABASE_URL: 'postgresql://u:s@localhost/x' };
const CHAVE = 'ab'.repeat(32);
const SHEETS = {
  GOOGLE_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/abc/exec',
  GOOGLE_WEBHOOK_TOKEN: 'token',
};

describe('validateEnv', () => {
  it('fora de produção aceita variáveis opcionais vazias', () => {
    expect(() => validateEnv({ ...minimo, COFRE_CHAVE_V1: '', GOOGLE_ESPELHO_EMPRESA_ID: '' })).not.toThrow();
  });

  it('em produção exige ao menos uma chave do cofre, com 32 bytes em hexadecimal, e a V1 diferente da V2', () => {
    const producao = { ...minimo, NODE_ENV: 'production' };
    expect(() => validateEnv(producao)).toThrow('COFRE_CHAVE_V1');
    expect(() => validateEnv({ ...producao, COFRE_CHAVE_V1: 'curta' })).toThrow('COFRE_CHAVE_V1');
    expect(() => validateEnv({ ...producao, COFRE_CHAVE_V1: CHAVE })).not.toThrow();
    expect(() => validateEnv({ ...producao, COFRE_CHAVE_V1: '', COFRE_CHAVE_V2: CHAVE })).not.toThrow();
    expect(() => validateEnv({ ...producao, COFRE_CHAVE_V1: CHAVE, COFRE_CHAVE_V2: 'curta' })).toThrow(
      'COFRE_CHAVE_V2',
    );
    const repetida = { COFRE_CHAVE_V1: CHAVE, COFRE_CHAVE_V2: CHAVE.toUpperCase() };
    expect(() => validateEnv({ ...producao, ...repetida })).toThrow('diferente');
  });

  it('espelho do Sheets exige a empresa dona da planilha', () => {
    expect(() => validateEnv({ ...minimo, ...SHEETS })).toThrow('GOOGLE_ESPELHO_EMPRESA_ID');
    const empresa = '11111111-1111-4111-8111-111111111111';
    expect(() => validateEnv({ ...minimo, ...SHEETS, GOOGLE_ESPELHO_EMPRESA_ID: empresa })).not.toThrow();
  });
});
