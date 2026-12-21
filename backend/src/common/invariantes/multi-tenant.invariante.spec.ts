import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as schema from '../../db/schema';

/**
 * Invariantes arquiteturais da preparação multi-tenant (M0).
 * Impede que novas tabelas ou novas injeções diretas de DRIZZLE/PG_POOL
 * entrem sem classificação antes do wrapper transacional da M4.
 */
const TABELAS_NEGOCIO_ESPERADAS = [
  'cacambas',
  'compradoras',
  'locais',
  'materiais',
  'movimentacoes',
  'programacoes_coleta',
  'subcontratadas',
  'transportadoras',
  'usuarios',
].sort();

const TABELAS_GLOBAIS_PERMITIDAS = new Set<string>(['empresas', 'tentativas_login', '__drizzle_migrations']);

// Inventário congelado na M0: será reduzido módulo a módulo até ficar vazio na M4
// (exceto health.controller.ts, que só executa SELECT 1).
const BASELINE_INJECAO_DRIZZLE_M0 = [
  'src/modules/auth/auth.service.ts',
  'src/modules/cacambas/cacambas.service.ts',
  'src/modules/compradoras/compradoras.service.ts',
  'src/modules/consulta-ia/consulta-ia.service.ts',
  'src/modules/dashboard/dashboard.service.ts',
  'src/modules/health/health.controller.ts',
  'src/modules/locais/locais.service.ts',
  'src/modules/materiais/materiais.service.ts',
  'src/modules/movimentacoes/movimentacoes.service.ts',
  'src/modules/programacoes/programacoes.service.ts',
  'src/modules/subcontratadas/subcontratadas.service.ts',
  'src/modules/transportadoras/transportadoras.service.ts',
].sort();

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

describe('Invariantes multi-tenant (M0)', () => {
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

  it('nenhum módulo novo injeta DRIZZLE, PG_POOL ou importa src/db/index além do baseline da M0', () => {
    const raizBackend = join(__dirname, '..', '..', '..');
    const dirModulos = join(raizBackend, 'src', 'modules');
    const arquivos = listarArquivosTsProducao(dirModulos);

    const comDrizzle: string[] = [];
    const comPgPoolOuDbIndex: string[] = [];

    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      const caminhoRelativo = relative(raizBackend, arquivo).replace(/\\/g, '/');

      if (/\bDRIZZLE\b/.test(conteudo)) {
        comDrizzle.push(caminhoRelativo);
      }
      if (/\bPG_POOL\b/.test(conteudo) || /db\/index['"]/.test(conteudo)) {
        comPgPoolOuDbIndex.push(caminhoRelativo);
      }
    }

    expect(comPgPoolOuDbIndex).toEqual([]);
    expect(comDrizzle.sort()).toEqual(BASELINE_INJECAO_DRIZZLE_M0);
  });
});
