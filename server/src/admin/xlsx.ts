import { crc32 } from 'node:zlib';

export interface Col { key: string; label: string; type?: 'usd' | 'int' | 'date' | 'text' | 'pct' | 'dur' | 'bool' }
export type Cell = string | number | boolean | null;
const iso = (v: number) => new Date(v).toISOString().replace('T', ' ').slice(0, 19);
export const plain = (c: Col, v: Cell): string | number => (v === null || v === undefined ? '' : c.type === 'usd' ? Number(v) / 100 : c.type === 'date' ? iso(Number(v)) : c.type === 'dur' ? Math.round(Number(v) / 60_000) : c.type === 'int' || c.type === 'pct' ? Number(v) : c.type === 'bool' ? (v ? 'Evet' : 'Hayır') : typeof v === 'object' ? JSON.stringify(v) : String(v));
const head = (c: Col) => c.label + (c.type === 'usd' ? ' ($)' : c.type === 'date' ? ' (UTC)' : c.type === 'dur' ? ' (dk)' : '');
/** Formül olarak çalışabilecek metinler etkisizleştirilir. */
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
export const toCsv = (cols: Col[], rows: Record<string, Cell>[]) =>
  '\ufeff' + [cols.map(head), ...rows.map((r) => cols.map((c) => plain(c, r[c.key])))].map((l) => l.map((v) => (typeof v === 'number' ? String(v).replace('.', ',') : `"${safe(v).replaceAll('"', '""')}"`)).join(';')).join('\r\n');

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** Bağımlılıksız .xlsx: tek sayfa, sıkıştırmasız zip. */
export function toXlsx(cols: Col[], rows: Record<string, Cell>[]) {
  const cell = (v: string | number, b = false) => (typeof v === 'number' && Number.isFinite(v) ? `<c><v>${v}</v></c>` : `<c t="inlineStr"${b ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`);
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const files: [string, string][] = [
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="Rapor" sheetId="1" r:id="r1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="r1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="20" customWidth="1"/>`).join('')}</cols><sheetData><row>${cols.map((c) => cell(head(c), true)).join('')}</row>${rows.map((r) => `<row>${cols.map((c) => cell(plain(c, r[c.key]))).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ];
  const out: Buffer[] = [], dir: Buffer[] = []; let off = 0;
  for (const [n, s] of files) {
    const name = Buffer.from(n), d = Buffer.from(s), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(0x5a21, 8); h.writeUInt32LE(crc32(d), 10); h.writeUInt32LE(d.length, 14); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(name.length, 22);
    out.push(Buffer.from('PK\x03\x04', 'latin1'), h, name, d);
    const e = Buffer.alloc(16); e.writeUInt32LE(off, 12);
    dir.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, e.subarray(2), name);
    off += 30 + name.length + d.length;
  }
  const cd = Buffer.concat(dir), end = Buffer.alloc(22); end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...out, cd, end]);
}
