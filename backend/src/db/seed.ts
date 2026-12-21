import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { lerArg } from './cli/comum';
import { db, pool } from './index';
import {
  cacambas,
  compradoras,
  EMPRESA_DEMO_CODIGO,
  EMPRESA_DEMO_ID,
  empresas,
  locais,
  materiais,
  subcontratadas,
  transportadoras,
} from './schema';

type CacambaSeed = {
  numero: string;
  tipoRecipiente: (typeof cacambas.$inferInsert)['tipoRecipiente'];
  perfilUso: (typeof cacambas.$inferInsert)['perfilUso'];
  taraPadraoKg: number;
  proprietario: string;
  local?: string;
  subcontratada?: string;
  materialAtual?: string;
  materialPadrao?: string;
  statusCarga: (typeof cacambas.$inferInsert)['statusCarga'];
  bloqueada?: boolean;
};

type SeedData = {
  transportadoras: string[];
  compradoras: { nome: string; transportadora: string; materiais: string[] }[];
  locais: { nome: string; funcao: (typeof locais.$inferInsert)['funcao'] }[];
  subcontratadas: string[];
  regrasColeta?: { de: string; para: string }[];
  materiaisSomenteRollOn?: string[];
  cacambas?: CacambaSeed[];
};

async function resolverTenantId(codigoEmpresa: string): Promise<string> {
  const codigo = codigoEmpresa.trim().toLowerCase();
  if (codigo === EMPRESA_DEMO_CODIGO) {
    await db
      .insert(empresas)
      .values({ id: EMPRESA_DEMO_ID, codigo: EMPRESA_DEMO_CODIGO, nome: 'Empresa Demo', estado: 'ATIVA' })
      .onConflictDoNothing();
    return EMPRESA_DEMO_ID;
  }

  const [emp] = await db.select({ id: empresas.id }).from(empresas).where(eq(empresas.codigo, codigo)).limit(1);
  if (!emp) {
    throw new Error(`Empresa "${codigo}" não encontrada. Provisione a empresa antes de rodar o seed.`);
  }
  return emp.id;
}

async function main() {
  const args = process.argv.slice(2);
  const codigoEmpresa = lerArg(args, 'empresa') ?? EMPRESA_DEMO_CODIGO;
  const arquivo =
    args.find((a, idx) => !a.startsWith('--') && (idx === 0 || args[idx - 1] !== '--empresa')) ??
    'seed-data/exemplo.json';

  const dados = JSON.parse(readFileSync(arquivo, 'utf-8')) as SeedData;
  const tenantId = await resolverTenantId(codigoEmpresa);
  console.log(`Usando ${arquivo} para empresa "${codigoEmpresa}" (${tenantId})`);

  await db
    .insert(transportadoras)
    .values(dados.transportadoras.map((nome) => ({ tenantId, nome })))
    .onConflictDoNothing();
  const transp = await db.select().from(transportadoras).where(eq(transportadoras.tenantId, tenantId));

  for (const c of dados.compradoras) {
    const t = transp.find((x) => x.nome === c.transportadora);
    if (!t) throw new Error(`Transportadora não encontrada: ${c.transportadora}`);
    await db.insert(compradoras).values({ tenantId, nome: c.nome, transportadoraId: t.id }).onConflictDoNothing();
  }
  const comp = await db.select().from(compradoras).where(eq(compradoras.tenantId, tenantId));

  for (const c of dados.compradoras) {
    const compradoraId = comp.find((x) => x.nome === c.nome)!.id;
    if (c.materiais.length) {
      await db
        .insert(materiais)
        .values(c.materiais.map((nome) => ({ tenantId, nome, compradoraId })))
        .onConflictDoNothing();
    }
  }

  // regra de coleta: o material "de" sai como "para" (devem ser da mesma compradora)
  const mats = await db.select().from(materiais).where(eq(materiais.tenantId, tenantId));
  for (const r of dados.regrasColeta ?? []) {
    const de = mats.find((m) => m.nome === r.de);
    const para = mats.find((m) => m.nome === r.para);
    if (!de || !para) throw new Error(`Regra de coleta com material inexistente: ${r.de} -> ${r.para}`);
    if (de.compradoraId !== para.compradoraId) {
      throw new Error(`Materiais de compradoras diferentes: ${r.de} -> ${r.para}`);
    }
    await db.update(materiais).set({ materialNaColetaId: para.id }).where(eq(materiais.id, de.id));
  }

  for (const nome of dados.materiaisSomenteRollOn ?? []) {
    const m = mats.find((x) => x.nome === nome);
    if (!m) throw new Error(`Material inexistente em materiaisSomenteRollOn: ${nome}`);
    await db.update(materiais).set({ permitePoli: false }).where(eq(materiais.id, m.id));
  }

  await db
    .insert(locais)
    .values(dados.locais.map((l) => ({ tenantId, ...l })))
    .onConflictDoNothing();
  await db
    .insert(subcontratadas)
    .values(dados.subcontratadas.map((nome) => ({ tenantId, nome })))
    .onConflictDoNothing();

  if (dados.cacambas?.length) {
    const [locsDb, subsDb] = await Promise.all([
      db.select().from(locais).where(eq(locais.tenantId, tenantId)),
      db.select().from(subcontratadas).where(eq(subcontratadas.tenantId, tenantId)),
    ]);

    const agora = new Date();
    const registros = dados.cacambas.map((c) => {
      const dono = transp.find((t) => t.nome === c.proprietario);
      if (!dono) throw new Error(`Proprietário não encontrado para caçamba ${c.numero}: ${c.proprietario}`);
      const loc = c.local ? locsDb.find((l) => l.nome === c.local) : null;
      const sub = c.subcontratada ? subsDb.find((s) => s.nome === c.subcontratada) : null;
      const matAtual = c.materialAtual ? mats.find((m) => m.nome === c.materialAtual) : null;
      const matPadrao = c.materialPadrao ? mats.find((m) => m.nome === c.materialPadrao) : null;

      return {
        tenantId,
        numero: c.numero,
        tipoRecipiente: c.tipoRecipiente,
        perfilUso: c.perfilUso,
        taraPadraoKg: c.taraPadraoKg.toFixed(2),
        proprietarioId: dono.id,
        localId: loc?.id ?? null,
        subcontratadaId: loc ? null : (sub?.id ?? null),
        materialAtualId: matAtual?.id ?? null,
        materialPadraoId: matPadrao?.id ?? null,
        statusCarga: c.statusCarga,
        bloqueada: c.bloqueada ?? false,
        dataAtualizacao: agora,
      };
    });

    await db
      .insert(cacambas)
      .values(registros)
      .onConflictDoNothing({ target: [cacambas.tenantId, cacambas.numero] });
    console.log(`Caçambas de exemplo garantidas: ${registros.length}`);
  }
}

main()
  .then(() => console.log('Seed concluído.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
