import { readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';
import { eq } from 'drizzle-orm';
import { lerArg } from './cli/comum';
import { db, pool } from './index';
import { cacambas, EMPRESA_DEMO_CODIGO, empresas, locais, materiais, subcontratadas, transportadoras } from './schema';

type Linha = Record<string, string>;
type NovaCacamba = typeof cacambas.$inferInsert;

// "Alumínio" e "Aluminio", maiúsculas e espaços extras viram a mesma chave
const chave = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const TIPOS: Record<string, NovaCacamba['tipoRecipiente']> = {
  'poli ecologica': 'POLI_ECOLOGICA',
  'poli convencional': 'POLI_CONVENCIONAL',
  'roll-on ecologica': 'ROLL_ON_ECOLOGICA',
  'roll-on reta': 'ROLL_ON_RETA',
};

const STATUS: Record<string, NovaCacamba['statusCarga']> = {
  vazia: 'VAZIA',
  'em enchimento': 'EM_ENCHIMENTO',
  'cheia p/ venda': 'CHEIA_P_VENDA',
  coletada: 'COLETADA',
};

function indexar<T extends { id: number; nome: string }>(linhas: T[]) {
  const mapa = new Map<string, T>();
  for (const l of linhas) {
    const k = chave(l.nome);
    if (mapa.has(k)) throw new Error(`Dois cadastros com o mesmo nome (sem acento/maiúscula): ${l.nome}`);
    mapa.set(k, l);
  }
  return mapa;
}

function lerData(texto: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const d = Number(m[1]);
  const mes = Number(m[2]);
  const a = Number(m[3]);
  const data = new Date(Date.UTC(a, mes - 1, d, 12));
  return data.getUTCDate() === d ? data : null; // recusa 31/02, por exemplo
}

async function main() {
  const args = process.argv.slice(2);
  const aplicar = args.includes('--aplicar');
  const codigoEmpresa = (lerArg(args, 'empresa') ?? EMPRESA_DEMO_CODIGO).trim().toLowerCase();
  const arquivo =
    args.find((a, idx) => !a.startsWith('--') && (idx === 0 || args[idx - 1] !== '--empresa')) ??
    'seed-data/cacambas-real.csv';

  const [empresa] = await db
    .select({ id: empresas.id, codigo: empresas.codigo })
    .from(empresas)
    .where(eq(empresas.codigo, codigoEmpresa))
    .limit(1);
  if (!empresa) {
    throw new Error(`Empresa "${codigoEmpresa}" não encontrada. Crie a empresa e rode o seed antes de importar o CSV.`);
  }
  const tenantId = empresa.id;

  const linhas: Linha[] = parse(readFileSync(arquivo, 'utf-8'), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  });
  console.log(
    `${aplicar ? 'APLICANDO' : 'SIMULAÇÃO (nada será gravado)'} — empresa "${empresa.codigo}" — ${arquivo}: ${linhas.length} linhas`,
  );

  const [transp, locs, subs, mats] = await Promise.all([
    db.select().from(transportadoras).where(eq(transportadoras.tenantId, tenantId)),
    db.select().from(locais).where(eq(locais.tenantId, tenantId)),
    db.select().from(subcontratadas).where(eq(subcontratadas.tenantId, tenantId)),
    db.select().from(materiais).where(eq(materiais.tenantId, tenantId)),
  ]);
  const mTransp = indexar(transp);
  const mLocais = indexar(locs);
  const mSubs = indexar(subs);
  const mMats = indexar(mats);

  const erros: string[] = [];
  const validas: NovaCacamba[] = [];
  const vistos = new Set<string>();

  linhas.forEach((l, i) => {
    const num = i + 2; // linha na planilha (1 = cabeçalho)
    const id = (l.ID_Cacamba ?? '').trim();
    const falha = (msg: string) => erros.push(`Linha ${num} (${id || '?'}): ${msg}`);

    if (!id) return falha('ID_Cacamba vazio');
    if (vistos.has(id.toLowerCase())) return falha('número repetido no arquivo');
    vistos.add(id.toLowerCase());

    const tipo = TIPOS[chave(l.Tipo_Recipiente ?? '')];
    if (!tipo) falha(`tipo de recipiente desconhecido: "${l.Tipo_Recipiente}"`);

    const status = STATUS[chave(l.Status_Carga ?? '')];
    if (!status) falha(`status desconhecido: "${l.Status_Carga}"`);

    const perfilTxt = chave(l.Perfil_Uso ?? '');
    const perfil: NovaCacamba['perfilUso'] | undefined = perfilTxt.startsWith('giro')
      ? 'GIRO_SUBCONTRATADA'
      : perfilTxt.startsWith('fixa')
        ? 'SOMENTE_FIXA'
        : undefined;
    if (!perfil) falha(`perfil de uso desconhecido: "${l.Perfil_Uso}"`);

    const tara = Number((l.Tara_Padrao_Kg ?? '').replace(',', '.'));
    if (!l.Tara_Padrao_Kg || !Number.isFinite(tara) || tara <= 0) falha(`tara inválida: "${l.Tara_Padrao_Kg}"`);

    const dono = mTransp.get(chave(l.Proprietario ?? ''));
    if (!dono) falha(`proprietário não cadastrado: "${l.Proprietario}"`);

    const data = lerData(l.Data_Atualizacao ?? '');
    if (!data) falha(`data inválida: "${l.Data_Atualizacao}" (use dd/mm/aaaa)`);

    const lugar = chave(l.Localizacao_Atual ?? '');
    const local = mLocais.get(lugar);
    const sub = mSubs.get(lugar);
    if (!local && !sub)
      falha(`local não cadastrado (nem como local, nem como subcontratada): "${l.Localizacao_Atual}"`);

    const achaMaterial = (campo: string) => {
      const txt = (l[campo] ?? '').trim();
      if (!txt) return null;
      const m = mMats.get(chave(txt));
      if (!m) falha(`${campo} não cadastrado: "${txt}"`);
      return m ?? null;
    };
    const atual = achaMaterial('Material_Atual');
    const padrao = achaMaterial('Material_Padrao');

    // coerência com as regras do sistema
    if (status && (local || sub)) {
      const funcao = local?.funcao;
      if ((status === 'COLETADA') !== (funcao === 'FORA_OPERACAO'))
        falha('coletada só fica em Fora de Operação (e só ela)');
      if (sub && status !== 'EM_ENCHIMENTO') falha('na subcontratada a caçamba só pode estar Em Enchimento');
      if (sub && perfil === 'SOMENTE_FIXA') falha('caçamba somente-fixa não fica em subcontratada');
      if (status === 'VAZIA' && funcao !== 'VAZIAS_GIRO') falha('vazia só fica em Vazias (giro)');
      if (status === 'CHEIA_P_VENDA' && funcao !== 'CHEIAS_VENDA' && funcao !== 'MISTO')
        falha('cheia p/ venda só fica em Cheias ou em local misto');
    }

    if (tipo && status && perfil && dono && data && (local || sub) && Number.isFinite(tara) && tara > 0) {
      validas.push({
        tenantId,
        numero: id,
        tipoRecipiente: tipo,
        perfilUso: perfil,
        taraPadraoKg: tara.toFixed(2),
        proprietarioId: dono.id,
        localId: local?.id ?? null,
        subcontratadaId: local ? null : sub!.id,
        materialAtualId: atual?.id ?? null,
        materialPadraoId: padrao?.id ?? null,
        statusCarga: status,
        dataAtualizacao: data,
      });
    }
  });

  if (erros.length) {
    console.error(`\n${erros.length} problema(s) encontrado(s):`);
    erros.forEach((e) => console.error(`  - ${e}`));
    console.error('\nCorrija o CSV (ou o cadastro) e rode de novo. Nada foi gravado.');
    process.exitCode = 1;
    return;
  }

  const contar = (itens: string[]) => {
    const t: Record<string, number> = {};
    itens.forEach((x) => {
      t[x] = (t[x] ?? 0) + 1;
    });
    return t;
  };
  const nomeLocal = (c: NovaCacamba) => locs.find((x) => x.id === c.localId)?.nome ?? 'subcontratadas';
  console.log(`\n${validas.length} caçambas válidas.`);
  console.log('Por status:', contar(validas.map((c) => c.statusCarga)));
  console.log('Por local:', contar(validas.map(nomeLocal)));

  if (!aplicar) {
    console.log('\nSimulação concluída: nada foi gravado. Rode de novo com --aplicar para importar.');
    return;
  }

  const inseridas = await db.transaction((tx) =>
    tx
      .insert(cacambas)
      .values(validas)
      .onConflictDoNothing({ target: [cacambas.tenantId, cacambas.numero] })
      .returning({ numero: cacambas.numero }),
  );
  console.log(`\nImportadas: ${inseridas.length}. Já existiam e foram mantidas: ${validas.length - inseridas.length}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
