import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { db, pool } from './index';
import {
  EMPRESA_DEMO_CODIGO,
  EMPRESA_DEMO_ID,
  empresas,
  transportadoras,
  compradoras,
  materiais,
  locais,
  subcontratadas,
} from './schema';

type SeedData = {
  transportadoras: string[];
  compradoras: { nome: string; transportadora: string; materiais: string[] }[];
  locais: { nome: string; funcao: (typeof locais.$inferInsert)['funcao'] }[];
  subcontratadas: string[];
  regrasColeta?: { de: string; para: string }[];
  materiaisSomenteRollOn?: string[];
};

async function main() {
  const arquivo = process.argv[2] ?? 'seed-data/exemplo.json';
  const dados = JSON.parse(readFileSync(arquivo, 'utf-8')) as SeedData;
  console.log(`Usando ${arquivo}`);

  await db
    .insert(empresas)
    .values({ id: EMPRESA_DEMO_ID, codigo: EMPRESA_DEMO_CODIGO, nome: 'Empresa Demo', estado: 'ATIVA' })
    .onConflictDoNothing();
  const tenantId = EMPRESA_DEMO_ID;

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
}

main()
  .then(() => console.log('Seed concluído.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
