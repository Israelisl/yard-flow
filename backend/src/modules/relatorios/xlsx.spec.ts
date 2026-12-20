import { inflateRawSync } from 'node:zlib';
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { gerarXlsxEmMemoria, neutralizarFormula } from './xlsx';

function extrairSheetXml(zip: Buffer): string {
  const marcador = Buffer.from('xl/worksheets/sheet1.xml', 'utf8');
  const idx = zip.indexOf(marcador);
  expect(idx).toBeGreaterThan(-1);
  const headerStart = idx - 30;
  const compSize = zip.readUInt32LE(headerStart + 18);
  const dataStart = idx + marcador.length;
  return inflateRawSync(zip.subarray(dataStart, dataStart + compSize)).toString('utf8');
}

describe('geração segura de XLSX (anti Formula Injection)', () => {
  it.each([
    ["=CMD|' /C calc'!A0", "'=CMD|' /C calc'!A0"],
    ['+1+1', "'+1+1"],
    ['-2+3', "'-2+3"],
    ['@SUM(1+1)', "'@SUM(1+1)"],
    ['\t=1+1', "'\t=1+1"],
    ['\r=1+1', "'\r=1+1"],
    ['  =HYPERLINK("http://evil")', '\'  =HYPERLINK("http://evil")'],
  ])('neutraliza payload de formula injection: %s', (entrada, esperado) => {
    expect(neutralizarFormula(entrada)).toBe(esperado);
  });

  it('gera arquivo ZIP/OOXML válido em memória com payload neutralizado', () => {
    const buf = gerarXlsxEmMemoria('Caçambas', ['Número', 'Observação'], [['R001', "=CMD|' /C calc'!A0"]]);
    expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304'); // PK\x03\x04
    const xml = extrairSheetXml(buf);
    expect(xml).toContain('&apos;=CMD|&apos; /C calc&apos;!A0');
  });

  it('recusa com 400 quando excede o teto de linhas', () => {
    expect(() => gerarXlsxEmMemoria('Teste', ['Col'], [['a'], ['b'], ['c']], 2)).toThrow(BadRequestException);
  });
});
