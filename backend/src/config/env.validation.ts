import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import { validarUrlAppsScript } from '../modules/integracoes/sheets/sheets-url';

class EnvironmentVariables {
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: string = 'development';

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY: number = 0;

  @IsOptional()
  @IsIn(['true', 'false'])
  SWAGGER_ENABLED?: string;

  @IsString({ message: 'não foi definida' })
  @Matches(/^postgres(ql)?:\/\//, {
    message: 'deve começar com postgresql://',
  })
  DATABASE_URL: string;

  @IsString({ message: 'não foi definida' })
  @MinLength(32, { message: 'deve ter pelo menos 32 caracteres (gere um segredo aleatório)' })
  JWT_SECRET: string;

  // ex.: 12h, 30m, 7d (número sem unidade seria lido como milissegundos)
  @Matches(/^\d+[smhd]$/, { message: 'use número + unidade s, m, h ou d (ex.: 12h)' })
  JWT_EXPIRES_IN: string = '12h';

  @IsNumber()
  @Min(0)
  @Max(100)
  TOLERANCIA_PESO_PERCENT: number = 4;

  @IsOptional()
  @IsString()
  GOOGLE_APPS_SCRIPT_URL?: string;

  @IsOptional()
  @IsString()
  GOOGLE_WEBHOOK_TOKEN?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated);

  if (errors.length > 0) {
    const detalhes = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`).join('\n  ');
    throw new Error(`Variáveis de ambiente inválidas:\n  ${detalhes}`);
  }

  const urlSheets = validated.GOOGLE_APPS_SCRIPT_URL?.trim();
  if (urlSheets) {
    validarUrlAppsScript(urlSheets);
    if (!validated.GOOGLE_WEBHOOK_TOKEN?.trim()) {
      throw new Error(
        'Variáveis de ambiente inválidas:\n  GOOGLE_WEBHOOK_TOKEN: obrigatório quando GOOGLE_APPS_SCRIPT_URL está definida',
      );
    }
  }

  return validated;
}
