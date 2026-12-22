import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RequestMethod } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { PERFIS_KEY } from '../decorators/perfis.decorator';
import * as schema from '../../db/schema';

/**
 * Invariantes arquiteturais multi-tenant.
 * Impede que novas tabelas fiquem sem classificação ou que módulos de negócio
 * acessem DRIZZLE, PG_POOL ou src/db/index fora do wrapper transacional TenantDbService.
 */
const TABELAS_NEGOCIO_ESPERADAS = [
  'auditoria',
  'cacambas',
  'compradoras',
  'configuracoes_empresa',
  'fila_espelho_planilha',
  'integracoes_espelho',
  'locais',
  'materiais',
  'motorista_pseudonimos',
  'movimentacoes',
  'programacoes_coleta',
  'sessoes',
  'subcontratadas',
  'suporte_registros',
  'transportadoras',
  'usuarios',
].sort();

const TABELAS_GLOBAIS_PERMITIDAS = new Set<string>(['empresas', 'tentativas_login', '__drizzle_migrations']);

function listarArquivosTsProducao(dir: string): string[] {
  const resultado: string[] = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const completo = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      resultado.push(...listarArquivosTsProducao(completo));
    } else if (entrada.name.endsWith('.ts') && !entrada.name.endsWith('.spec.ts')) {
      resultado.push(completo);
    }
  }
  return resultado;
}

describe('Invariantes multi-tenant', () => {
  it('toda tabela definida em schema.ts está classificada como negócio ou global permitida', () => {
    const tabelasNoSchema = new Set<string>();
    const nomeSimbolo = Symbol.for('drizzle:Name');

    for (const exportado of Object.values(schema)) {
      if (exportado && typeof exportado === 'object' && nomeSimbolo in exportado) {
        const nome = (exportado as Record<symbol, unknown>)[nomeSimbolo];
        if (typeof nome === 'string') {
          tabelasNoSchema.add(nome);
        }
      }
    }

    const tabelasNegocioEncontradas = [...tabelasNoSchema]
      .filter((nome) => !TABELAS_GLOBAIS_PERMITIDAS.has(nome))
      .sort();

    expect(tabelasNegocioEncontradas).toEqual(TABELAS_NEGOCIO_ESPERADAS);
  });

  it('nenhum arquivo de src/modules importa ou injeta DRIZZLE, PG_POOL ou src/db/index fora do wrapper', () => {
    const raizBackend = join(__dirname, '..', '..', '..');
    const dirModulos = join(raizBackend, 'src', 'modules');
    const arquivos = listarArquivosTsProducao(dirModulos);

    const violacoes: string[] = [];

    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      const caminhoRelativo = relative(raizBackend, arquivo).replace(/\\/g, '/');

      if (
        /\bDRIZZLE(_INTERNO)?\b/.test(conteudo) ||
        /\bPG_POOL(_INTERNO)?\b/.test(conteudo) ||
        /db\/index['"]/.test(conteudo)
      ) {
        violacoes.push(caminhoRelativo);
      }
    }

    expect(violacoes).toEqual([]);
  });

  it('toda rota que altera dados declara os perfis permitidos ou está na lista de rotas abertas a qualquer perfil', async () => {
    const LIBERADAS = new Set(['AuthController', 'SuporteController', 'ConsultaIaController']);
    const dirModulos = join(__dirname, '..', '..', 'modules');
    const semPerfil: string[] = [];

    for (const arquivo of listarArquivosTsProducao(dirModulos).filter((a) => a.endsWith('.controller.ts'))) {
      const exportados = (await import(pathToFileURL(arquivo).href)) as Record<string, new () => object>;
      for (const [nome, classe] of Object.entries(exportados)) {
        if (!nome.endsWith('Controller') || LIBERADAS.has(nome)) continue;
        const prototipo = classe.prototype as Record<string, unknown>;
        for (const metodo of Object.getOwnPropertyNames(prototipo)) {
          const handler = prototipo[metodo] as object;
          const verbo = Reflect.getMetadata('method', handler) as RequestMethod | undefined;
          if (verbo === undefined || verbo === RequestMethod.GET) continue;
          if (!Reflect.getMetadata(PERFIS_KEY, handler) && !Reflect.getMetadata(PERFIS_KEY, classe)) {
            semPerfil.push(`${nome}.${metodo}`);
          }
        }
      }
    }

    expect(semPerfil).toEqual([]);
  });

  it('DatabaseModule não usa @Global() e não exporta DRIZZLE nem PG_POOL', () => {
    const raizBackend = join(__dirname, '..', '..', '..');
    const dbModule = readFileSync(join(raizBackend, 'src', 'db', 'db.module.ts'), 'utf8');

    expect(dbModule).not.toMatch(/^\s*@Global\s*\(/m);
    expect(dbModule).toMatch(/exports:\s*\[\s*TenantDbService\s*\]/);
  });
});
