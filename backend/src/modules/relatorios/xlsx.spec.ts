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
    ['\u0001\u200B=1+1', "'=1+1"],
    ['obs\u0000\u000B ok', 'obs ok'],
  ])('neutraliza payload de formula injection: %s', (entrada, esperado) => {
    expect(neutralizarFormula(entrada)).toBe(esperado);
  });

  it('gera arquivo ZIP/OOXML válido em memória com payload neutralizado, datas, nulos e >26 colunas', () => {
    const colunas = Array.from({ length: 28 }, (_, i) => `C${i + 1}`);
    const linha = [
      'R001',
      "=CMD|' /C calc'!A0",
      new Date('2026-12-20T12:00:00Z'),
      null,
      undefined,
      123,
      true,
      'A & B < C > "D"',
      ...Array.from({ length: 20 }, () => 'ok'),
    ];
    const buf = gerarXlsxEmMemoria('///', colunas, [linha]);
    expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304'); // PK\x03\x04
    const xml = extrairSheetXml(buf);
    expect(xml).toContain('&apos;=CMD|&apos; /C calc&apos;!A0');
    // 2026-12-20 09:00 em São Paulo
    expect(xml).toContain('<c r="C2" s="1"><v>46376.375</v></c>');
    expect(xml).toContain('<c r="F2"><v>123</v></c>');
    expect(xml).toContain('A &amp; B &lt; C &gt; &quot;D&quot;');
    expect(xml).toContain('r="AB2"');
  });

  it('recusa com 400 quando excede o teto de linhas', () => {
    expect(() => gerarXlsxEmMemoria('Teste', ['Col'], [['a'], ['b'], ['c']], 2)).toThrow(BadRequestException);
  });
});
