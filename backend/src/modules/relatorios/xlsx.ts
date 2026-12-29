import { deflateRawSync } from 'node:zlib';
import { BadRequestException } from '@nestjs/common';
import { FUSO_OPERACAO } from '../../common/fuso';
import { removerUnicodeInvisivel } from '../../common/pipes/sanitizar-unicode.pipe';

export const TETO_LINHAS_EXPORTACAO = 5_000;

const PREFIXO_FORMULA = /^[=+\-@\t\r]/;

export type ValorCelula = string | number | boolean | Date | null | undefined;

export function neutralizarFormula(valor: Exclude<ValorCelula, Date>): string {
  if (valor === null || valor === undefined) return '';
  // dado antigo ou importado pode ter controle que o XML proíbe: um só já impede de abrir a planilha
  const texto = removerUnicodeInvisivel(String(valor));
  if (PREFIXO_FORMULA.test(texto) || PREFIXO_FORMULA.test(texto.trimStart())) {
    return `'${texto}`;
  }
  return texto;
}

/** Data como o Excel guarda: dias desde 1899-12-30, na hora de São Paulo. */
function dataParaSerial(data: Date): number {
  const local = data.toLocaleString('sv-SE', { timeZone: FUSO_OPERACAO }).replace(' ', 'T');
  return Date.parse(`${local}Z`) / 86_400_000 + 25_569;
}

function gerarCelula(ref: string, valor: ValorCelula): string {
  if (typeof valor === 'number' && Number.isFinite(valor)) return `<c r="${ref}"><v>${valor}</v></c>`;
  if (valor instanceof Date) return `<c r="${ref}" s="1"><v>${dataParaSerial(valor)}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t>${escaparXml(neutralizarFormula(valor))}</t></is></c>`;
}

function escaparXml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function nomeColuna(indice: number): string {
  let n = indice + 1;
  let col = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    col = String.fromCharCode(65 + resto) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function empacotarZip(arquivos: Array<{ nome: string; conteudo: Buffer }>): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;

  for (const arq of arquivos) {
    const nomeBuf = Buffer.from(arq.nome, 'utf8');
    const comprimido = deflateRawSync(arq.conteudo);
    const checksum = crc32(arq.conteudo);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(comprimido.length, 18);
    localHeader.writeUInt32LE(arq.conteudo.length, 22);
    localHeader.writeUInt16LE(nomeBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    locais.push(localHeader, nomeBuf, comprimido);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(comprimido.length, 20);
    centralHeader.writeUInt32LE(arq.conteudo.length, 24);
    centralHeader.writeUInt16LE(nomeBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centrais.push(centralHeader, nomeBuf);

    offset += localHeader.length + nomeBuf.length + comprimido.length;
  }

  const centralBuf = Buffer.concat(centrais);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(arquivos.length, 8);
  eocd.writeUInt16LE(arquivos.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locais, centralBuf, eocd]);
}

export function gerarXlsxEmMemoria(
  nomeAba: string,
  cabecalhos: string[],
  linhas: ValorCelula[][],
  tetoLinhas = TETO_LINHAS_EXPORTACAO,
): Buffer {
  if (linhas.length > tetoLinhas) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      codigo: 'EXPORTACAO_ACIMA_DO_TETO',
      message: `A exportação excede o limite máximo de ${tetoLinhas} linhas.`,
    });
  }

  const abaSegura = escaparXml(nomeAba.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Dados');
  const todasLinhas = [cabecalhos, ...linhas];

  const xmlLinhas = todasLinhas
    .map((linha, rIdx) => {
      const numLinha = rIdx + 1;
      const celulas = linha.map((valor, cIdx) => gerarCelula(`${nomeColuna(cIdx)}${numLinha}`, valor)).join('');
      return `<row r="${numLinha}">${celulas}</row>`;
    })
    .join('');

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${xmlLinhas}</sheetData></worksheet>`;

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${abaSegura}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  // estilo 1 = data e hora (formato 22 do Excel, que segue o idioma de quem abre)
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="1"><font/></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border/></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const wbRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  return empacotarZip([
    { nome: '[Content_Types].xml', conteudo: Buffer.from(contentTypesXml, 'utf8') },
    { nome: '_rels/.rels', conteudo: Buffer.from(rootRelsXml, 'utf8') },
    { nome: 'xl/workbook.xml', conteudo: Buffer.from(workbookXml, 'utf8') },
    { nome: 'xl/_rels/workbook.xml.rels', conteudo: Buffer.from(wbRelsXml, 'utf8') },
    { nome: 'xl/styles.xml', conteudo: Buffer.from(stylesXml, 'utf8') },
    { nome: 'xl/worksheets/sheet1.xml', conteudo: Buffer.from(sheetXml, 'utf8') },
  ]);
}
