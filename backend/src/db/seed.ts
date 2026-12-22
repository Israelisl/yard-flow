import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { AuditoriaService } from '../modules/auditoria/auditoria.service';
import { hashSenha } from '../modules/auth/senha';
import { CacambasService } from '../modules/cacambas/cacambas.service';
import { MovimentacoesService } from '../modules/movimentacoes/movimentacoes.service';
import { ProgramacoesService } from '../modules/programacoes/programacoes.service';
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
  movimentacoes,
  programacoesColeta,
  subcontratadas,
  transportadoras,
  usuarios,
} from './schema';
import { executarComTenant, TenantDbService, type Transacao } from './tenant-db.service';

// `dias` = há quantos dias aconteceu, contados do momento em que o seed roda
type PassoSeed = { dias: number; motorista?: string } & (
  | { op: 'SAIDA_VAZIA'; subcontratada: string; material: string }
  | {
      op: 'RETORNO_CHEIA';
      local: string;
      pesoBrutoKg: number;
      numeroNf: string;
      pesoNfKg: number;
      justificativa?: string;
    }
  | { op: 'CORRECAO_NF'; pesoNfKg: number }
  | { op: 'MOVIMENTACAO_INTERNA'; local: string; material?: string }
  | { op: 'PROGRAMAR_COLETA'; compradora: string; emDias: number }
  | { op: 'CANCELAR_COLETA' }
  | { op: 'VENDA_COLETA'; material: string; local: string; pesoBrutoKg: number; numeroNf?: string }
  | { op: 'PREENCHER_NF_VENDA'; numeroNf: string }
  | { op: 'RETORNO_COMPRADORA'; local?: string; substitui?: string }
  | { op: 'ESTORNO'; justificativa: string }
);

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
  historico?: PassoSeed[];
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

async function resolverTenantId(tx: Transacao, codigo: string): Promise<string> {
  if (codigo === EMPRESA_DEMO_CODIGO) {
    await tx
      .insert(empresas)
      .values({ id: EMPRESA_DEMO_ID, codigo: EMPRESA_DEMO_CODIGO, nome: 'Empresa Demo', estado: 'ATIVA' })
      .onConflictDoNothing();
    return EMPRESA_DEMO_ID;
  }

  const [emp] = await tx.select({ id: empresas.id }).from(empresas).where(eq(empresas.codigo, codigo)).limit(1);
  if (!emp) {
    throw new Error(`Empresa "${codigo}" não encontrada. Provisione a empresa antes de rodar o seed.`);
  }
  return emp.id;
}

async function garantirOperadorDemo(tx: Transacao, tenantId: string): Promise<number> {
  const email = 'operador@demo.exemplo';
  // inativo e com senha descartada: só assina o histórico, nunca entra no sistema
  await tx
    .insert(usuarios)
    .values({
      tenantId,
      nome: 'Operador Demo',
      email,
      perfil: 'LOGISTICA',
      ativo: false,
      senhaHash: await hashSenha(randomBytes(32).toString('base64url')),
    })
    .onConflictDoNothing();
  const [operador] = await tx
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.tenantId, tenantId), eq(usuarios.email, email)));
  return operador.id;
}

/** Executa os passos pelos serviços da API, em ordem de data, para que valham as mesmas regras do sistema. */
async function aplicarHistorico(
  tx: Transacao,
  tenantId: string,
  lista: CacambaSeed[],
  novas: Map<string, number>,
  agora: Date,
) {
  const usuarioId = await garantirOperadorDemo(tx, tenantId);
  const [locs, subs, mats, comps] = [
    await tx.select().from(locais).where(eq(locais.tenantId, tenantId)),
    await tx.select().from(subcontratadas).where(eq(subcontratadas.tenantId, tenantId)),
    await tx.select().from(materiais).where(eq(materiais.tenantId, tenantId)),
    await tx.select().from(compradoras).where(eq(compradoras.tenantId, tenantId)),
  ];
  const idDe = (itens: { id: number; nome: string }[], nome: string) => {
    const item = itens.find((i) => i.nome === nome);
    if (!item) throw new Error(`Cadastro inexistente no histórico: ${nome}`);
    return item.id;
  };

  // os serviços abrem savepoints dentro da transação do seed
  const tenantDb = new TenantDbService(tx);
  const auditoria = new AuditoriaService(tenantDb);
  const movs = new MovimentacoesService(
    tenantDb,
    new CacambasService(tenantDb, auditoria),
    new ConfigService({ TOLERANCIA_PESO_PERCENT: 4 }),
    auditoria,
  );
  const programacoes = new ProgramacoesService(tenantDb, auditoria);
  const ultimaMov = new Map<number, string>();
  const ultimaProgramacao = new Map<number, number>();
  const instante = (dias: number) => new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000);

  const executar = async (cacambaId: number, passo: PassoSeed) => {
    const quando = instante(passo.dias);
    const { motorista } = passo;
    switch (passo.op) {
      case 'SAIDA_VAZIA':
        return movs.registrarSaidaVazia(
          {
            cacambaId,
            motorista,
            subcontratadaId: idDe(subs, passo.subcontratada),
            materialId: idDe(mats, passo.material),
          },
          usuarioId,
          quando,
        );
      case 'RETORNO_CHEIA': {
        const { pesoBrutoKg, numeroNf, pesoNfKg, justificativa } = passo;
        const localDestinoId = idDe(locs, passo.local);
        return movs.registrarRetornoCheia(
          { cacambaId, motorista, pesoBrutoKg, numeroNf, pesoNfKg, justificativa, localDestinoId },
          usuarioId,
          quando,
        );
      }
      case 'CORRECAO_NF':
        return movs.registrarCorrecaoNf({ cacambaId, pesoNfKg: passo.pesoNfKg }, usuarioId, quando);
      case 'MOVIMENTACAO_INTERNA':
        return movs.registrarMovimentacaoInterna(
          {
            cacambaId,
            motorista,
            localDestinoId: idDe(locs, passo.local),
            materialId: passo.material ? idDe(mats, passo.material) : undefined,
          },
          usuarioId,
          quando,
        );
      case 'VENDA_COLETA':
        return movs.registrarVendaColeta(
          {
            cacambaId,
            motorista,
            materialId: idDe(mats, passo.material),
            localDestinoId: idDe(locs, passo.local),
            pesoBrutoKg: passo.pesoBrutoKg,
            numeroNf: passo.numeroNf,
          },
          usuarioId,
          quando,
        );
      case 'RETORNO_COMPRADORA': {
        const cacambaSubstituidaId = passo.substitui ? novas.get(passo.substitui) : undefined;
        if (passo.substitui && !cacambaSubstituidaId) {
          throw new Error(`A fixa ${passo.substitui} já existia no banco: a troca do histórico não pode ser refeita.`);
        }
        return movs.registrarRetornoCompradora(
          {
            cacambaId,
            motorista,
            cacambaSubstituidaId,
            localDestinoId: passo.local ? idDe(locs, passo.local) : undefined,
          },
          usuarioId,
          quando,
        );
      }
      case 'PREENCHER_NF_VENDA':
        return movs.preencherNfVenda(ultimaMov.get(cacambaId)!, { numeroNf: passo.numeroNf }, usuarioId, quando);
      case 'ESTORNO':
        return movs.estornarMovimentacao(
          ultimaMov.get(cacambaId)!,
          { justificativa: passo.justificativa },
          usuarioId,
          quando,
        );
      case 'PROGRAMAR_COLETA': {
        const { id } = await programacoes.criar(
          {
            cacambaId,
            compradoraId: idDe(comps, passo.compradora),
            dataPrevista: instante(-passo.emDias).toISOString().slice(0, 10),
          },
          usuarioId,
          quando,
        );
        ultimaProgramacao.set(cacambaId, id);
        await tx
          .update(programacoesColeta)
          .set({ criadoEm: quando, atualizadoEm: quando })
          .where(eq(programacoesColeta.id, id));
        return null;
      }
      case 'CANCELAR_COLETA': {
        const id = ultimaProgramacao.get(cacambaId)!;
        await programacoes.cancelar(id, usuarioId);
        await tx.update(programacoesColeta).set({ atualizadoEm: quando }).where(eq(programacoesColeta.id, id));
        return null;
      }
    }
  };

  const passos = lista
    .flatMap((c) => (novas.has(c.numero) ? (c.historico ?? []).map((passo) => ({ numero: c.numero, passo })) : []))
    .sort((a, b) => b.passo.dias - a.passo.dias);

  for (const { numero, passo } of passos) {
    const cacambaId = novas.get(numero)!;
    try {
      const resultado = await executar(cacambaId, passo);
      if (resultado?.movimentacao) ultimaMov.set(cacambaId, resultado.movimentacao.id);
    } catch (causa) {
      const motivo = causa instanceof Error ? causa.message : String(causa);
      throw new Error(`Caçamba ${numero}, ${passo.op} de ${passo.dias} dias atrás: ${motivo}`, { cause: causa });
    }
  }

  // o lançamento aparece como feito na hora do fato, e não no dia em que o seed rodou
  await tx
    .update(movimentacoes)
    .set({ criadoEm: sql`${movimentacoes.dataHora}` })
    .where(and(eq(movimentacoes.tenantId, tenantId), inArray(movimentacoes.cacambaId, [...novas.values()])));
}

async function conferirSituacaoFinal(
  tx: Transacao,
  esperadas: (typeof cacambas.$inferInsert)[],
  novas: Map<string, number>,
) {
  const finais = await tx
    .select()
    .from(cacambas)
    .where(inArray(cacambas.id, [...novas.values()]));
  for (const final of finais) {
    const esperada = esperadas.find((e) => e.numero === final.numero)!;
    for (const campo of ['localId', 'subcontratadaId', 'materialAtualId', 'statusCarga', 'bloqueada'] as const) {
      if (final[campo] !== esperada[campo]) {
        throw new Error(
          `Caçamba ${final.numero}: o histórico termina com ${campo}=${final[campo]}, mas o arquivo diz ${esperada[campo]}.`,
        );
      }
    }
  }
}

async function semear(tx: Transacao, tenantId: string, dados: SeedData, agora: Date) {
  await tx
    .insert(transportadoras)
    .values(dados.transportadoras.map((nome) => ({ tenantId, nome })))
    .onConflictDoNothing();
  const transp = await tx.select().from(transportadoras).where(eq(transportadoras.tenantId, tenantId));

  for (const c of dados.compradoras) {
    const t = transp.find((x) => x.nome === c.transportadora);
    if (!t) throw new Error(`Transportadora não encontrada: ${c.transportadora}`);
    await tx.insert(compradoras).values({ tenantId, nome: c.nome, transportadoraId: t.id }).onConflictDoNothing();
  }
  const comp = await tx.select().from(compradoras).where(eq(compradoras.tenantId, tenantId));

  for (const c of dados.compradoras) {
    const compradoraId = comp.find((x) => x.nome === c.nome)!.id;
    if (c.materiais.length) {
      await tx
        .insert(materiais)
        .values(c.materiais.map((nome) => ({ tenantId, nome, compradoraId })))
        .onConflictDoNothing();
    }
  }

  // regra de coleta: o material "de" sai como "para" (devem ser da mesma compradora)
  const mats = await tx.select().from(materiais).where(eq(materiais.tenantId, tenantId));
  for (const r of dados.regrasColeta ?? []) {
    const de = mats.find((m) => m.nome === r.de);
    const para = mats.find((m) => m.nome === r.para);
    if (!de || !para) throw new Error(`Regra de coleta com material inexistente: ${r.de} -> ${r.para}`);
    if (de.compradoraId !== para.compradoraId) {
      throw new Error(`Materiais de compradoras diferentes: ${r.de} -> ${r.para}`);
    }
    await tx.update(materiais).set({ materialNaColetaId: para.id }).where(eq(materiais.id, de.id));
  }

  for (const nome of dados.materiaisSomenteRollOn ?? []) {
    const m = mats.find((x) => x.nome === nome);
    if (!m) throw new Error(`Material inexistente em materiaisSomenteRollOn: ${nome}`);
    await tx.update(materiais).set({ permitePoli: false }).where(eq(materiais.id, m.id));
  }

  await tx
    .insert(locais)
    .values(dados.locais.map((l) => ({ tenantId, ...l })))
    .onConflictDoNothing();
  await tx
    .insert(subcontratadas)
    .values(dados.subcontratadas.map((nome) => ({ tenantId, nome })))
    .onConflictDoNothing();

  if (dados.cacambas?.length) {
    const [locsDb, subsDb] = await Promise.all([
      tx.select().from(locais).where(eq(locais.tenantId, tenantId)),
      tx.select().from(subcontratadas).where(eq(subcontratadas.tenantId, tenantId)),
    ]);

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

    const comHistorico = new Set(dados.cacambas.filter((c) => c.historico?.length).map((c) => c.numero));
    const vazias = locsDb.find((l) => l.funcao === 'VAZIAS_GIRO');
    if (comHistorico.size && !vazias) throw new Error('O histórico exige um local de vazias de giro.');

    // quem tem histórico entra vazia no pátio e chega à situação do arquivo pelos próprios passos
    const inseridas = await tx
      .insert(cacambas)
      .values(
        registros.map((r) =>
          comHistorico.has(r.numero)
            ? {
                ...r,
                localId: vazias!.id,
                subcontratadaId: null,
                materialAtualId: null,
                statusCarga: 'VAZIA' as const,
                bloqueada: false,
              }
            : r,
        ),
      )
      .onConflictDoNothing({ target: [cacambas.tenantId, cacambas.numero] })
      .returning({ id: cacambas.id, numero: cacambas.numero });
    console.log(`Caçambas criadas: ${inseridas.length} de ${registros.length} (as demais já existiam)`);

    const novas = new Map(inseridas.filter((c) => comHistorico.has(c.numero)).map((c) => [c.numero, c.id]));
    if (novas.size) {
      await executarComTenant(tenantId, () => aplicarHistorico(tx, tenantId, dados.cacambas!, novas, agora));
      await conferirSituacaoFinal(tx, registros, novas);
      console.log(`Histórico aplicado em ${novas.size} caçambas`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const codigoEmpresa = (lerArg(args, 'empresa') ?? EMPRESA_DEMO_CODIGO).trim().toLowerCase();
  const arquivo =
    args.find((a, idx) => !a.startsWith('--') && (idx === 0 || args[idx - 1] !== '--empresa')) ??
    'seed-data/exemplo.json';

  const dados = JSON.parse(readFileSync(arquivo, 'utf-8')) as SeedData;
  if (codigoEmpresa !== EMPRESA_DEMO_CODIGO && dados.cacambas?.some((c) => c.historico?.length)) {
    throw new Error(`${arquivo} tem histórico de demonstração e só pode ser carregado na empresa "demo".`);
  }

  // tudo ou nada: uma falha no meio não deixa caçamba com histórico pela metade
  await db.transaction(async (tx) => {
    const tenantId = await resolverTenantId(tx, codigoEmpresa);
    await tx.execute(sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`);
    console.log(`Usando ${arquivo} para empresa "${codigoEmpresa}" (${tenantId})`);
    await semear(tx, tenantId, dados, new Date());
  });
}

main()
  .then(() => console.log('Seed concluído.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
