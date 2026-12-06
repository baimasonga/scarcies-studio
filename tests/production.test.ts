import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate } from '../src/core/project';
import { EMPTY_BOOK, newClient, newOrder } from '../src/core/clients';
import {
  EMPTY_WORKSHOP,
  Workshop,
  issueForJob,
  jobFromProject,
  jobProgress,
  lowStock,
  moveJob,
  tickJob,
  JOB_STAGES,
  moveStock,
  parseWorkshop,
  serializeWorkshop,
  sewingOperations,
  stageFromOps,
  tickOp,
  workload,
} from '../src/core/production';
import { jobListSheets, sewingOrderSheets } from '../src/export/production';
import { buildPdf } from '../src/export/pdf';

const tpl = (id: string) => newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === id)!, [], 'Ama');

describe('sewing order', () => {
  it('cuts first, sews shoulders before sleeves and sides, hems and checks last', () => {
    const ops = sewingOperations(tpl('kaftan-classic'));
    const at = (re: RegExp) => ops.findIndex((o) => re.test(o.text));
    expect(ops[0].kind).toBe('cut');
    expect(at(/shoulder/)).toBeLessThan(at(/sleeves into the armholes/));
    expect(at(/sleeves into the armholes/)).toBeLessThan(at(/side and underarm/));
    expect(at(/side and underarm/)).toBeLessThan(at(/^Hem/));
    expect(ops[ops.length - 1].kind).toBe('check');
    // right and left shoulders are one step
    expect(ops.filter((o) => /shoulder/.test(o.text)).length).toBe(1);
    expect(ops.every((o) => o.minutes > 0)).toBe(true);
  });

  it('a shirt: interfacing, collar, cuffs, buttonholes', () => {
    const text = sewingOperations(tpl('shirt-classic'))
      .map((o) => o.text)
      .join('\n');
    expect(text).toMatch(/interfacing/);
    expect(text).toMatch(/collar to the neckline/);
    expect(text).toMatch(/buttonholes/);
  });

  it('an ensemble: each garment made start to finish, named', () => {
    const ops = sewingOperations(tpl('agbada-ensemble'));
    const garments = [...new Set(ops.filter((o) => o.garment).map((o) => o.garment))];
    expect(garments).toEqual(['Sokoto', 'Buba', 'Agbada']);
    expect(ops.filter((o) => o.kind === 'cut').length).toBe(3);
  });
});

describe('jobs', () => {
  const book = () => {
    const c = newClient('Ama');
    const o = { ...newOrder('Wedding kaftan'), due: '2026-12-20', project: 'Kaftan' };
    return { ...EMPTY_BOOK, clients: [{ ...c, orders: [o] }] };
  };

  it('a job from the project links to the client book card and order', () => {
    const b = book();
    const p = { ...tpl('kaftan-classic'), name: 'Kaftan' };
    p.client = { ...p.client, bookId: b.clients[0].id };
    const j = jobFromProject(p, b);
    expect(j.clientId).toBe(b.clients[0].id);
    expect(j.orderId).toBe(b.clients[0].orders[0].id);
    expect(j.title).toBe('Wedding kaftan');
    expect(j.due).toBe('2026-12-20');
    expect(j.pieces.length).toBe(3);
    expect(j.materials.some((m) => m.kind === 'fabric' && m.needMm > 1000)).toBe(true);
    expect(j.stage).toBe('todo');
  });

  it('ticking steps moves the job along; moving it moves the order', () => {
    const b = book();
    const p = { ...tpl('kaftan-classic'), name: 'Kaftan' };
    p.client = { ...p.client, bookId: b.clients[0].id };
    let j = jobFromProject(p, b);
    j = tickOp(j, j.ops[0].id, true, 's1');
    expect(j.stage).toBe('sewing');
    expect(j.ops[0].by).toBe('s1');
    expect(jobProgress(j)).toBeGreaterThan(0);
    for (const o of j.ops) j = tickOp(j, o.id, true);
    expect(stageFromOps(j)).toBe('ready');
    const w: Workshop = { ...EMPTY_WORKSHOP, jobs: [{ ...j, stage: 'todo' }], staff: [], stock: [], moves: [] };
    const r = moveJob(w, b, j.id, 'checking');
    expect(r.workshop.jobs[0].stage).toBe('checking');
    expect(r.book.clients[0].orders[0].status).toBe('fitting');
    // ticking the steps moves the order with the job too
    const w2: Workshop = { ...EMPTY_WORKSHOP, jobs: [jobFromProject(p, b)], staff: [], stock: [], moves: [] };
    const t = tickJob(w2, b, w2.jobs[0].id, w2.jobs[0].ops[0].id, true);
    expect(t.workshop.jobs[0].stage).toBe('sewing');
    expect(t.book.clients[0].orders[0].status).toBe(JOB_STAGES.find((x) => x.id === 'sewing')!.order);
    expect(t.book).not.toBe(b);
  });

  it('workload adds up the work left per person', () => {
    const j = { ...jobFromProject(tpl('kaftan-classic'), null), assignee: 's1' };
    const w: Workshop = { staff: [{ id: 's1', name: 'Fatu', role: 'apprentice', active: true }], jobs: [j], stock: [], moves: [] };
    const [l] = workload(w);
    expect(l.jobs).toBe(1);
    expect(l.minutesLeft).toBe(j.ops.reduce((s, o) => s + o.minutes, 0));
  });
});

describe('stock', () => {
  it('takes the cloth a job needs, in the stock unit, and says what is short', () => {
    const j = jobFromProject(tpl('kaftan-classic'), null);
    const cloth = j.materials.find((m) => m.kind === 'fabric')!;
    let w: Workshop = { staff: [], jobs: [j], stock: [{ id: 'st1', kind: 'fabric', name: 'Wax', assetId: cloth.assetId, unit: 'yd', qty: 10, reorderAt: 8 }], moves: [] };
    const r = issueForJob(w, j.id, '2026-12-05');
    w = r.workshop;
    const used = 10 - w.stock[0].qty;
    expect(used * 914.4).toBeGreaterThanOrEqual(cloth.needMm - 10);
    expect(w.moves[0].jobId).toBe(j.id);
    expect(w.jobs[0].materials.find((m) => m.kind === 'fabric')!.issuedMm).toBeGreaterThanOrEqual(cloth.needMm - 10);
    // the trim is not in stock
    expect(r.short.join(' ')).toMatch(/not in stock/);
    expect(lowStock(w).length).toBe(1);
    // never below nothing
    w = moveStock(w, 'st1', -100);
    expect(w.stock[0].qty).toBe(0);
  });

  it('does not count a length out of pieces or spools', () => {
    const j = jobFromProject(tpl('kaftan-classic'), null);
    const cloth = j.materials.find((m) => m.kind === 'fabric')!;
    const w: Workshop = { staff: [], jobs: [j], stock: [{ id: 'st1', kind: 'fabric', name: 'Wax', assetId: cloth.assetId, unit: 'piece', qty: 10 }], moves: [] };
    const r = issueForJob(w, j.id, '2026-12-05');
    expect(r.workshop.stock[0].qty).toBe(10);
    expect(r.short.join(' ')).toMatch(/by the piece/);
  });

  it('a workshop file round-trips and rejects other files', () => {
    const j = jobFromProject(tpl('shirt-classic'), null);
    const w: Workshop = { staff: [{ id: 's', name: 'Fatu', role: 'tailor', active: true }], jobs: [j], stock: [{ id: 'x', kind: 'trim', name: 'Braid', unit: 'm', qty: 3 }], moves: [] };
    const back = parseWorkshop(serializeWorkshop(w));
    expect(back.jobs[0].ops.length).toBe(j.ops.length);
    expect(back.staff[0].name).toBe('Fatu');
    expect(() => parseWorkshop('{"format":"x"}')).toThrow(/not a Scarcies/);
  });

  it('prints the sewing order and the job list', () => {
    const j = { ...jobFromProject(tpl('agbada-ensemble'), null), assignee: 's' };
    const staff = [{ id: 's', name: 'Fatu', role: 'apprentice' as const, active: true }];
    const sheets = sewingOrderSheets(j, staff, 'cm', '2026-12-05');
    expect(sheets.length).toBeGreaterThanOrEqual(1);
    const list = jobListSheets({ staff, jobs: [j], stock: [], moves: [] }, '2026-12-05');
    expect(list).toHaveLength(1);
    const pdf = buildPdf([...sheets, ...list], { title: 'jobs' });
    // a long list goes on over more pages, every job on one of them
    const many = Array.from({ length: 70 }, (_, i) => ({ ...j, id: `j${i}`, title: `Job ${i}` }));
    const pages = jobListSheets({ staff, jobs: many, stock: [], moves: [] }, '2026-12-05');
    expect(pages.length).toBeGreaterThan(1);
    const titles = pages.flatMap((pg) => pg.ops.filter((o) => o.t === 'text' && /^Job \d+$/.test(o.text)));
    expect(titles).toHaveLength(70);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
  });
});
