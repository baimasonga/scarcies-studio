import { describe, it, expect } from 'vitest';
import { addLook, newCollection, newLook, suggestColourways } from '../src/core/collections';
import { clientSheet, lineSheets, lookbookSheets } from '../src/export/lookbook';
import { buildPdf } from '../src/export/pdf';

// a 4x4 JPEG
const JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDy2iiivpTkP//Z';
const pic = { src: JPEG, w: 600, h: 800 };

function line(n: number) {
  let c = { ...newCollection('Harmattan Nights', 'Harmattan 2027'), theme: 'Indigo dyers at dusk', palette: ['#1b2a6b', '#d4a12a', '#f3ead8', '#5a2e1a'] };
  for (let i = 0; i < n; i++)
    c = addLook(
      c,
      newLook(`Look ${i + 1}`, i % 2 ? 'Iro and buba' : 'Kaftan', {
        image: JPEG,
        price: 450000 + i * 1000,
        sizes: 'S to XXL',
        fabrics: [{ name: 'Indigo resist', swatch: JPEG }],
        colourways: suggestColourways(c.palette, 3),
      }),
    );
  return c;
}
const texts = (ops: { t: string; text?: string }[]) => ops.filter((o) => o.t === 'text').map((o) => o.text!);

describe('lookbook', () => {
  it('prints a cover, a page per look and the line sheet, nine to a page', () => {
    const c = line(11);
    const pics = Object.fromEntries([...c.looks.map((l) => [l.id, pic]), ...c.looks.map((l) => [`${l.id}:0`, { src: JPEG, w: 100, h: 100 }]), ['board', { src: JPEG, w: 1600, h: 1000 }]]);
    const sheets = lookbookSheets(c, { pics, currency: 'Le', showPrices: true, studio: 'Scarcies', date: '2026-12-05' });
    expect(sheets).toHaveLength(1 + 11 + 2);
    expect(texts(sheets[0].ops)).toContain('Harmattan Nights');
    expect(texts(sheets[0].ops).join(' ')).toMatch(/11 looks/);
    expect(texts(sheets[3].ops)).toContain('LOOK 03');
    expect(texts(sheets[3].ops)).toContain('Le 452,000');
    expect(sheets[3].ops.filter((o) => o.t === 'image').length).toBe(2);
    // every picture stays on the page
    for (const s of sheets) for (const o of s.ops) if (o.t === 'image') expect(o.x >= 0 && o.y >= 0 && o.x + o.w <= 210.01 && o.y + o.h <= 297.01).toBe(true);
    const pdf = buildPdf(sheets, { title: 'Lookbook' });
    expect(new TextDecoder().decode(pdf.slice(0, 8))).toMatch(/^%PDF/);
  });

  it('leaves prices out when asked', () => {
    const c = line(2);
    const s = lineSheets(c, { pics: {}, currency: 'Le', showPrices: false, date: '2026-12-05' }, 2);
    expect(texts(s[0].ops).some((t) => t.startsWith('Le '))).toBe(false);
  });

  it('gives a client a sheet with the colourways to tick and a place to sign', () => {
    const c = line(1);
    const s = clientSheet(c, c.looks[0], { pics: { [c.looks[0].id]: pic }, currency: 'Le', showPrices: true, date: '2026-12-05', client: 'Aminata Conteh', studio: 'Scarcies' });
    const t = texts(s.ops);
    expect(t).toContain('Prepared for Aminata Conteh');
    expect(t).toContain('CHOOSE YOUR COLOURWAY');
    expect(t).toContain('Approved by');
    expect(t.filter((x) => / ground$/.test(x))).toHaveLength(3);
  });
});
