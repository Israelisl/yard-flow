import { eq } from 'drizzle-orm';
import type { Database } from '../db/db.module';
import {
  cacambas,
  compradoras,
  EMPRESA_DEMO_CODIGO,
  EMPRESA_DEMO_ID,
  empresas,
  locais,
  materiais,
  sessoes,
  subcontratadas,
  transportadoras,
  usuarios,
} from '../db/schema';
import { hashSenha } from '../modules/auth/senha';
import { hashTokenSessao } from '../modules/auth/sessao-token';

export const EMPRESA_DE_TESTE = EMPRESA_DEMO_CODIGO;
export const EMAIL_DE_TESTE = 'admin@teste.local';
export const SENHA_DE_TESTE = 'senha-de-teste-123';

let hashDeTeste: Promise<string> | undefined;
const hashDaSenha = () => (hashDeTeste ??= hashSenha(SENHA_DE_TESTE));

type NovaCacamba = typeof cacambas.$inferInsert;

export async function criarCenario(db: Database, tokenSessao?: string) {
  const [empresa] = await db
    .insert(empresas)
    .values({
      id: EMPRESA_DEMO_ID,
      codigo: EMPRESA_DE_TESTE,
      nome: 'Empresa Demo',
      estado: 'ATIVA',
    })
    .returning();

  const [usuario] = await db
    .insert(usuarios)
    .values({
      tenantId: empresa.id,
      nome: 'Administrador de Teste',
      email: EMAIL_DE_TESTE,
      senhaHash: await hashDaSenha(),
      perfil: 'ADMIN',
    })
    .returning();

  if (tokenSessao) {
    await db.insert(sessoes).values({
      tenantId: empresa.id,
      usuarioId: usuario.id,
      tokenHash: hashTokenSessao(tokenSessao),
      expiraEm: new Date(Date.now() + 12 * 60 * 60 * 1000),
    });
  }

  const tenantId = empresa.id;

  const [tA, tB] = await db
    .insert(transportadoras)
    .values([
      { tenantId, nome: 'Transportadora A' },
      { tenantId, nome: 'Transportadora B' },
    ])
    .returning();

  const [compA, compB, compInativa] = await db
    .insert(compradoras)
    .values([
      { tenantId, nome: 'Compradora A', transportadoraId: tA.id },
      { tenantId, nome: 'Compradora B', transportadoraId: tB.id },
      { tenantId, nome: 'Compradora Inativa', transportadoraId: tA.id, ativo: false },
    ])
    .returning();

  const [material1, material1Contaminado, materialRollOn, material3, materialInativo, materialDeCompradoraInativa] =
    await db
      .insert(materiais)
      .values([
        { tenantId, nome: 'Material 1', compradoraId: compA.id },
        { tenantId, nome: 'Material 1 Contaminado', compradoraId: compA.id },
        { tenantId, nome: 'Material Só Roll-on', compradoraId: compA.id, permitePoli: false },
        { tenantId, nome: 'Material 3', compradoraId: compB.id },
        { tenantId, nome: 'Material Inativo', compradoraId: compA.id, ativo: false },
        { tenantId, nome: 'Material da Compradora Inativa', compradoraId: compInativa.id },
      ])
      .returning();
  await db.update(materiais).set({ materialNaColetaId: material1Contaminado.id }).where(eq(materiais.id, material1.id));

  const [vazias, fixas, cheias, misto, fora] = await db
    .insert(locais)
    .values([
      { tenantId, nome: 'Pátio Vazias', funcao: 'VAZIAS_GIRO' },
      { tenantId, nome: 'Pátio Fixas', funcao: 'FIXAS' },
      { tenantId, nome: 'Pátio Cheias', funcao: 'CHEIAS_VENDA' },
      { tenantId, nome: 'Pátio Misto', funcao: 'MISTO' },
      { tenantId, nome: 'Fora de Operação', funcao: 'FORA_OPERACAO' },
    ] as const)
    .returning();

  const [sub1, sub2, subInativa] = await db
    .insert(subcontratadas)
    .values([
      { tenantId, nome: 'Subcontratada 1' },
      { tenantId, nome: 'Subcontratada 2' },
      { tenantId, nome: 'Subcontratada Inativa', ativo: false },
    ])
    .returning();

  const base = { tenantId, perfilUso: 'GIRO_SUBCONTRATADA', proprietarioId: tA.id } as const;
  const nova = (c: NovaCacamba) => c;
  const [r1, r2, p1, pb, fixa, naSub, cheia, coletada] = await db
    .insert(cacambas)
    .values([
      nova({
        ...base,
        numero: 'R001',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        taraPadraoKg: '2400.00',
        statusCarga: 'VAZIA',
        localId: vazias.id,
      }),
      nova({
        ...base,
        numero: 'R002',
        tipoRecipiente: 'ROLL_ON_RETA',
        taraPadraoKg: '2350.00',
        statusCarga: 'VAZIA',
        localId: vazias.id,
      }),
      nova({
        ...base,
        numero: 'P001',
        tipoRecipiente: 'POLI_ECOLOGICA',
        taraPadraoKg: '950.00',
        statusCarga: 'VAZIA',
        localId: vazias.id,
      }),
      nova({
        ...base,
        numero: 'PB01',
        tipoRecipiente: 'POLI_CONVENCIONAL',
        taraPadraoKg: '1100.00',
        statusCarga: 'VAZIA',
        localId: vazias.id,
        proprietarioId: tB.id,
      }),
      nova({
        ...base,
        numero: 'RF01',
        tipoRecipiente: 'ROLL_ON_RETA',
        taraPadraoKg: '2390.00',
        statusCarga: 'EM_ENCHIMENTO',
        localId: fixas.id,
        perfilUso: 'SOMENTE_FIXA',
        materialAtualId: material1.id,
      }),
      nova({
        ...base,
        numero: 'R010',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        taraPadraoKg: '2430.00',
        statusCarga: 'EM_ENCHIMENTO',
        subcontratadaId: sub1.id,
        materialAtualId: material1.id,
      }),
      nova({
        ...base,
        numero: 'R020',
        tipoRecipiente: 'ROLL_ON_ECOLOGICA',
        taraPadraoKg: '2410.00',
        statusCarga: 'CHEIA_P_VENDA',
        localId: cheias.id,
        materialAtualId: material1.id,
      }),
      nova({
        ...base,
        numero: 'R030',
        tipoRecipiente: 'ROLL_ON_RETA',
        taraPadraoKg: '2380.00',
        statusCarga: 'COLETADA',
        localId: fora.id,
      }),
    ])
    .returning();

  return {
    empresa,
    usuario,
    transportadoras: { A: tA, B: tB },
    compradoras: { A: compA, B: compB, inativa: compInativa },
    materiais: {
      material1,
      material1Contaminado,
      materialRollOn,
      material3,
      materialInativo,
      materialDeCompradoraInativa,
    },
    locais: { vazias, fixas, cheias, misto, fora },
    subcontratadas: { sub1, sub2, inativa: subInativa },
    cacambas: {
      /** roll-on, giro, vazia, proprietária A */ r1,
      /** roll-on, giro, vazia, proprietária A */ r2,
      /** poli, giro, vazia, proprietária A */ p1,
      /** poli, giro, vazia, proprietária B */ pb,
      /** somente-fixa, em enchimento na baia */ fixa,
      /** em enchimento na subcontratada 1 */ naSub,
      /** cheia para venda */ cheia,
      /** coletada, fora de operação */ coletada,
    },
  };
}

export type Cenario = Awaited<ReturnType<typeof criarCenario>>;
