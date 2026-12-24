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
  ValidateIf,
  validateSync,
} from 'class-validator';
import { lerChavesCofre, versaoAtualCofre } from '../modules/integracoes/sheets/cofre-cripto';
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

  @ValidateIf((env: EnvironmentVariables) => Boolean(env.GOOGLE_ESPELHO_EMPRESA_ID))
  @Matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, { message: 'deve ser o id (UUID) da empresa da planilha' })
  GOOGLE_ESPELHO_EMPRESA_ID?: string;

  // cifram o segredo do MFA e as credenciais de integração; formato e exigência ficam em exigirChavesCofre
  @IsOptional()
  @IsString()
  COFRE_CHAVE_V1?: string;

  @IsOptional()
  @IsString()
  COFRE_CHAVE_V2?: string;
}

/** Durante a troca as duas chaves convivem; fora de produção podem faltar. */
function exigirChavesCofre({ NODE_ENV, COFRE_CHAVE_V1, COFRE_CHAVE_V2 }: EnvironmentVariables): void {
  let versao: number;
  try {
    versao = versaoAtualCofre(lerChavesCofre({ COFRE_CHAVE_V1, COFRE_CHAVE_V2 }));
  } catch (erro) {
    throw new Error(`Variáveis de ambiente inválidas:\n  ${(erro as Error).message}`, { cause: erro });
  }
  if (NODE_ENV === 'production' && !versao) {
    throw new Error('Variáveis de ambiente inválidas:\n  defina COFRE_CHAVE_V1 ou COFRE_CHAVE_V2 em produção');
  }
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

  exigirChavesCofre(validated);

  const urlSheets = validated.GOOGLE_APPS_SCRIPT_URL?.trim();
  if (urlSheets) {
    validarUrlAppsScript(urlSheets);
    if (!validated.GOOGLE_WEBHOOK_TOKEN?.trim()) {
      throw new Error(
        'Variáveis de ambiente inválidas:\n  GOOGLE_WEBHOOK_TOKEN: obrigatório quando GOOGLE_APPS_SCRIPT_URL está definida',
      );
    }
    if (!validated.GOOGLE_ESPELHO_EMPRESA_ID) {
      throw new Error(
        'Variáveis de ambiente inválidas:\n  GOOGLE_ESPELHO_EMPRESA_ID: obrigatório quando GOOGLE_APPS_SCRIPT_URL está definida',
      );
    }
  }

  return validated;
}
