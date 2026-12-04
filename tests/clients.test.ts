import { describe, it, expect } from 'vitest';
import { ClientBook, balance, clientBalance, daysUntil, dueOrders, mergeBooks, money, newClient, newOrder, parseBook, searchClients, serializeBook, EMPTY_BOOK } from '../src/core/clients';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, parseProject, serializeProject } from '../src/core/project';
import { BUNDLED_ASSETS } from '../src/assets/catalog';
import { quoteSheet } from '../src/export/quotePdf';
import { buildPdf } from '../src/export/pdf';
import { DEFAULT_RATES, defaultChoice, fabricGroups, fabricNeed, priceQuote, projectTrims, quoteText, typicalHours } from '../src/core/quote';

const book = (): ClientBook => {
  const a = newClient('Aminata Kamara', undefined, '2026-11-01');
  a.phone = '+232 76 123 456';
  const o1 = { ...newOrder('Wedding kaba', '2026-11-02'), price: 600, due: '2026-12-10', payments: [{ date: '2026-11-02', amount: 300 }] };
  const o2 = { ...newOrder('Church boubou', '2026-11-20'), price: 400, due: '2026-12-01', status: 'sewing' as const, payments: [] };
  a.orders = [o1, o2];
  const b = newClient('Mohamed Sesay', { unit: 'in', measurements: { ...DEFAULT_MEASUREMENTS, chest: 1100, stomach: 1150 } }, '2026-11-05');
  b.orders = [{ ...newOrder('Agbada', '2026-11-05'), price: 1500, status: 'collected', due: '2026-11-30', payments: [{ date: '2026-11-30', amount: 1500 }] }];
  return { clients: [a, b], currency: 'Le' };
};

describe('client book', () => {
  it('works out what each client still owes', () => {
    const bk = book();
    expect(balance(bk.clients[0].orders[0])).toBe(300);
    expect(clientBalance(bk.clients[0])).toBe(700);
    expect(clientBalance(bk.clients[1])).toBe(0);
    expect(balance({ ...bk.clients[0].orders[1], status: 'cancelled' })).toBe(0);
    expect(balance({ ...bk.clients[0].orders[0], payments: [{ date: 'x', amount: 900 }] })).toBe(0);
  });

  it('lists open orders by due date, late ones first, leaving collected ones out', () => {
    const due = dueOrders(book(), '2026-12-04');
    expect(due.map((d) => d.order.title)).toEqual(['Church boubou', 'Wedding kaba']);
    expect(due[0].days).toBe(-3);
    expect(daysUntil('2026-12-10', '2026-12-04')).toBe(6);
  });

  it('finds clients by name, phone digits or order', () => {
    const bk = book();
    expect(searchClients(bk, 'amin').map((c) => c.name)).toEqual(['Aminata Kamara']);
    expect(searchClients(bk, '123456').map((c) => c.name)).toEqual(['Aminata Kamara']);
    expect(searchClients(bk, 'agbada').map((c) => c.name)).toEqual(['Mohamed Sesay']);
    expect(searchClients(bk, '')).toHaveLength(2);
  });

  it('saves and reads back every field, and refuses other files', () => {
    const bk = book();
    const back = parseBook(serializeBook(bk));
    expect(back).toEqual(bk);
    expect(back.clients[1].measurements.stomach).toBe(1150);
    expect(() => parseBook(JSON.stringify({ format: 'scarcies-studio-project' }))).toThrow(/not a Scarcies Studio client book/);
    expect(() => parseBook(JSON.stringify({ format: 'scarcies-studio-clients', formatVersion: 99, clients: [] }))).toThrow(/newer version/);
  });

  it('repairs a damaged card instead of failing', () => {
    const raw = { format: 'scarcies-studio-clients', formatVersion: 1, clients: [{ name: 'Fatu', measurements: { chest: 'x', waist: 800, bogus: 5 }, orders: [{ title: 'Dress', status: 'weird', price: 'free' }] }] };
    const bk = parseBook(JSON.stringify(raw));
    const c = bk.clients[0];
    expect(c.measurements.chest).toBe(DEFAULT_MEASUREMENTS.chest);
    expect(c.measurements.waist).toBe(800);
    expect((c.measurements as unknown as Record<string, number>).bogus).toBeUndefined();
    expect(c.orders[0].status).toBe('quote');
    expect(c.orders[0].price).toBe(0);
    expect(bk.currency).toBe(EMPTY_BOOK.currency);
  });

  it('restoring a backup adds new clients and keeps the newer card, removing nobody', () => {
    const mine = book();
    const old = structuredClone(mine);
    old.clients[0].phone = 'old number';
    old.clients[0].updatedAt = '2026-10-01';
    const extra = newClient('Isatu Bangura');
    const r = mergeBooks(mine, { ...old, clients: [...old.clients, extra] });
    expect(r.added).toBe(1);
    expect(r.updated).toBe(0);
    expect(r.book.clients[0].phone).toBe('+232 76 123 456');
    const newer = structuredClone(mine);
    newer.clients[0].updatedAt = '2026-12-31';
    newer.clients[0].phone = 'new';
    expect(mergeBooks(mine, newer).book.clients[0].phone).toBe('new');
  });

  it('writes money the way a workshop does', () => {
    expect(money(1500, 'Le')).toBe('Le 1,500');
    expect(money(12.5, '')).toBe('12.50');
  });

  it("a project remembers which card its client is on", () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], BUNDLED_ASSETS);
    p.client.bookId = 'c-123';
    expect(parseProject(serializeProject(p)).project.client.bookId).toBe('c-123');
  });
});

describe('fabric and price quote', () => {
  const p = newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'kaftan-classic')!, BUNDLED_ASSETS);

  it('has one cloth group for a plain kaftan, and one per garment in an ensemble', () => {
    expect(fabricGroups(p)).toHaveLength(1);
    const ens = newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'agbada-ensemble')!, BUNDLED_ASSETS);
    const g = fabricGroups(ens);
    expect(g[0].garment).toBe('Agbada');
    expect(g.map((x) => x.garment).sort()).toEqual(['Agbada', 'Buba', 'Sokoto']);
    expect(typicalHours(ens)).toBe(16 + 6 + 4);
  });

  it('adds cloth, trims, notions, labour, costs and margin, rounding the price up', () => {
    const [g] = fabricGroups(p);
    const need = fabricNeed(g, { ...defaultChoice(g), price: 40, per: 'yd' });
    expect(need.cost).toBe(need.buy.yards * 40);
    const rates = { ...DEFAULT_RATES, labourPerHour: 25, overheadPct: 10, profitPct: 20, roundTo: 5, depositPct: 50 };
    const q = priceQuote({ fabrics: [need], trims: [{ name: 'Braid', buyMm: 2500, pricePerM: 10 }], extras: [{ label: 'Thread', amount: 15 }, { label: 'Zip', amount: 0 }], labourHours: 6, rates });
    expect(q.lines.map((l) => l.label)).toEqual([g.name, 'Braid', 'Thread']);
    const materials = need.cost + 25 + 15;
    expect(q.materials).toBeCloseTo(materials, 6);
    expect(q.labour).toBe(150);
    expect(q.overhead).toBeCloseTo((materials + 150) * 0.1, 2);
    expect(q.profit).toBeCloseTo((materials + 150 + q.overhead) * 0.2, 2);
    expect(q.total % 5).toBe(0);
    expect(q.total).toBeGreaterThanOrEqual(q.materials + q.labour + q.overhead + q.profit);
    expect(q.total - (q.materials + q.labour + q.overhead + q.profit)).toBeLessThan(5);
    expect(q.deposit).toBe(Math.ceil(q.total / 2 / 5) * 5);
    const text = quoteText(q, 'Le', '6 h');
    expect(text[text.length - 1]).toMatch(/^Price: Le [\d,]+, deposit Le [\d,]+$/);
  });

  it('charges nothing for cloth the client brings, and counts pieces when sold by the piece', () => {
    const [g] = fabricGroups(p);
    expect(fabricNeed(g, { ...defaultChoice(g), supplied: true, price: 100 }).cost).toBe(0);
    const byPiece = fabricNeed(g, { ...defaultChoice(g), price: 300, per: 'piece', pieceYards: 6 });
    expect(byPiece.pieces).toBe(Math.ceil(byPiece.buy.yards / 6));
    expect(byPiece.cost).toBe(byPiece.pieces * 300);
    expect(priceQuote({ fabrics: [], trims: [], extras: [], labourHours: 2, labourFixed: 99, rates: { ...DEFAULT_RATES, roundTo: 0, overheadPct: 0, profitPct: 0 } }).total).toBe(99);
  });

  it('prices the trims sewn on, from the shop list', () => {
    // the classic kaftan template has gold braid on its neckline
    const t = projectTrims(p, { ...DEFAULT_RATES, trimPrices: { 'Gold braid': 12 } });
    expect(t).toHaveLength(1);
    expect(t[0].name).toBe('Gold braid');
    expect(t[0].buyMm).toBeGreaterThan(0);
    expect(t[0].pricePerM).toBe(12);
  });

  it('prints a one-page quote without the workshop margin on it', () => {
    const [g] = fabricGroups(p);
    const need = fabricNeed(g, { ...defaultChoice(g), price: 40 });
    const q = priceQuote({ fabrics: [need], trims: [], extras: [], labourHours: 6, rates: { ...DEFAULT_RATES, labourPerHour: 25 } });
    const sheet = quoteSheet({ shopName: 'Scarcies Tailoring', shopContact: 'Freetown', clientName: 'Aminata Kamara', title: 'Wedding kaftan', garment: 'Kaftan', date: '2026-12-04', currency: 'Le', quote: q, labourNote: '6 h', fabrics: [{ name: g.name, garment: g.garment, yards: need.buy.yards, metres: need.buy.metres, widthMm: need.choice.widthMm, supplied: false, layout: need.layout }] });
    const texts = sheet.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text);
    expect(texts).toContain('Aminata Kamara');
    expect(texts).toContain(money(q.total, 'Le'));
    expect(texts).toContain('Sewing and finishing');
    expect(texts.some((t) => /Margin/.test(t))).toBe(false);
    const pdf = buildPdf([sheet], { title: 'Quote' });
    expect(new TextDecoder('latin1').decode(pdf.slice(0, 8))).toMatch(/^%PDF-/);
  });
});
