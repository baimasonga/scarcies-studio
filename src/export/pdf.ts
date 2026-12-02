// Minimal vector PDF 1.4 writer. Pages are drawn in millimetres: each content
// stream starts with a transform from mm (y down) to PDF points (y up), so a
// 100 mm line is exactly 283.4646 pt. Text uses the standard Helvetica fonts
// that every PDF viewer provides; images are embedded JPEGs (DCTDecode).

import { Op, Sheet, hexToRgb } from './drawing';

export const MM_TO_PT = 72 / 25.4;

const num = (n: number) => {
  const s = (Math.round(n * 10000) / 10000).toString();
  return s === '-0' ? '0' : s;
};

function escText(s: string) {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (c >= 32 && c < 127) out += ch;
    else if (c >= 160 && c < 256) out += '\\' + c.toString(8).padStart(3, '0');
    else if (ch === '–' || ch === '—') out += '-';
    else if (ch === '×') out += '\\327';
    else out += '?';
  }
  return out;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function jpegSize(bytes: Uint8Array): { w: number; h: number } {
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xc3) return { h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8] };
    i += 2 + len;
  }
  throw new Error('Not a JPEG image');
}

interface ImageRes {
  name: string;
  bytes: Uint8Array;
  w: number;
  h: number;
}

function opsToStream(ops: Op[], images: ImageRes[], imageIndex: Map<string, ImageRes>): string {
  const out: string[] = [];
  for (const o of ops) {
    if (o.t === 'path') {
      if (o.pts.length < 2) continue;
      out.push('q');
      if (o.stroke) out.push(`${hexToRgb(o.stroke).map(num).join(' ')} RG`);
      if (o.fill) out.push(`${hexToRgb(o.fill).map(num).join(' ')} rg`);
      out.push(`${num(o.width ?? 0.3)} w 1 j 1 J`);
      out.push(o.dash ? `[${o.dash.map(num).join(' ')}] 0 d` : '[] 0 d');
      out.push(`${num(o.pts[0].x)} ${num(o.pts[0].y)} m`);
      for (let i = 1; i < o.pts.length; i++) out.push(`${num(o.pts[i].x)} ${num(o.pts[i].y)} l`);
      if (o.closed) out.push('h');
      out.push(o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S');
      out.push('Q');
    } else if (o.t === 'text') {
      const w = o.text.length * o.size * (o.bold ? 0.56 : 0.52);
      const dx = o.anchor === 'middle' ? -w / 2 : o.anchor === 'end' ? -w : 0;
      const [r, g, b] = hexToRgb(o.color ?? '#000000');
      const a = ((o.rotate ?? 0) * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      // text matrix flips y back so glyphs read upright in the y-down page frame
      const tx = o.x + dx * c;
      const ty = o.y + dx * s;
      out.push(`q BT ${num(r)} ${num(g)} ${num(b)} rg /${o.bold ? 'F2' : 'F1'} ${num(o.size)} Tf ${num(c)} ${num(s)} ${num(s)} ${num(-c)} ${num(tx)} ${num(ty)} Tm (${escText(o.text)}) Tj ET Q`);
    } else if (o.t === 'image') {
      let res = imageIndex.get(o.dataUrl);
      if (!res) {
        if (!o.dataUrl.startsWith('data:image/jpeg')) throw new Error('PDF images must be JPEG data URLs');
        const bytes = dataUrlToBytes(o.dataUrl);
        const { w, h } = jpegSize(bytes);
        res = { name: `Im${images.length + 1}`, bytes, w, h };
        images.push(res);
        imageIndex.set(o.dataUrl, res);
      }
      out.push(`q ${num(o.w)} 0 0 ${num(-o.h)} ${num(o.x)} ${num(o.y + o.h)} cm /${res.name} Do Q`);
    }
  }
  return out.join('\n');
}

export function sheetStream(sheet: Sheet, images: ImageRes[], imageIndex: Map<string, ImageRes>): string {
  const hPt = sheet.heightMm * MM_TO_PT;
  const parts = [`${num(MM_TO_PT)} 0 0 ${num(-MM_TO_PT)} 0 ${num(hPt)} cm`];
  if (sheet.clipped && sheet.clip) {
    const c = sheet.clip;
    const off = sheet.clippedOffset ?? { x: 0, y: 0 };
    parts.push(`q ${num(c.x)} ${num(c.y)} ${num(c.w)} ${num(c.h)} re W n`);
    parts.push(`1 0 0 1 ${num(off.x)} ${num(off.y)} cm`);
    parts.push(opsToStream(sheet.clipped, images, imageIndex));
    parts.push('Q');
  }
  parts.push(opsToStream(sheet.ops, images, imageIndex));
  return parts.join('\n');
}

const enc = (s: string) => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
};

export function buildPdf(sheets: Sheet[], meta: { title: string; subject?: string }): Uint8Array {
  const images: ImageRes[] = [];
  const imageIndex = new Map<string, ImageRes>();
  const streams = sheets.map((s) => sheetStream(s, images, imageIndex));
  // object numbers: 1 catalog, 2 pages, 3 F1, 4 F2, 5 info, then pages/contents, then images
  const objs: (Uint8Array | string)[] = [];
  const pageObjStart = 6;
  const imageObjStart = pageObjStart + sheets.length * 2;
  const xobj = images.length ? `/XObject << ${images.map((im, i) => `/${im.name} ${imageObjStart + i} 0 R`).join(' ')} >>` : '';
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Count ${sheets.length} /Kids [${sheets.map((_, i) => `${pageObjStart + 2 * i} 0 R`).join(' ')}] >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objs[5] = `<< /Title (${escText(meta.title)}) /Subject (${escText(meta.subject ?? '')}) /Creator (Scarcies Studio) /Producer (Scarcies Studio PDF writer) >>`;
  sheets.forEach((s, i) => {
    const w = num(s.widthMm * MM_TO_PT);
    const h = num(s.heightMm * MM_TO_PT);
    objs[pageObjStart + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xobj} >> /Contents ${pageObjStart + 2 * i + 1} 0 R >>`;
    objs[pageObjStart + 2 * i + 1] = `<< /Length ${streams[i].length} >>\nstream\n${streams[i]}\nendstream`;
  });
  images.forEach((im, i) => {
    const head = enc(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);
    const tail = enc('\nendstream');
    const all = new Uint8Array(head.length + im.bytes.length + tail.length);
    all.set(head, 0);
    all.set(im.bytes, head.length);
    all.set(tail, head.length + im.bytes.length);
    objs[imageObjStart + i] = all;
  });

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };
  push(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = offset;
    push(enc(`${i} 0 obj\n`));
    const o = objs[i];
    push(typeof o === 'string' ? enc(o) : o);
    push(enc('\nendobj\n'));
  }
  const xref = offset;
  let x = `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  x += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  push(enc(x));
  const out = new Uint8Array(offset);
  let p = 0;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}
