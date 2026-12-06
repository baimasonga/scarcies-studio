// Production: the workshop behind the client book. A job is one garment
// order going through the workshop (cutting, sewing, finishing, checking),
// with its sewing order (each operation in the order it is done, who did it),
// the apprentice it is given to, and the cloth and trims it takes from stock.
// Kept on this computer, like the client book; the pure parts live here and
// are tested. A job may point at a client book order: moving the job on the
// board moves the order's status too.

import { Pattern, PatternPiece, cuttingLoop } from './pattern';
import { Project, draftProject, projectGarment, wornGarments } from './project';
import { printablePieces } from './kaftan';
import { ClientBook, OrderStatus, newId, today } from './clients';
import { Vec2 } from './geometry';
import { bestLayout, buyAmount, YARD_MM } from './fabricLayout';
import { fabricGroups } from './quote';
import { trimNeeds } from '../export/notions';
import { EDGE_NAMES } from './tools';

export const WORKSHOP_FORMAT = 'scarcies-studio-workshop';
export const WORKSHOP_VERSION = 1;

export type JobStage = 'todo' | 'cutting' | 'sewing' | 'finishing' | 'checking' | 'ready';

export const JOB_STAGES: { id: JobStage; label: string; order: OrderStatus }[] = [
  { id: 'todo', label: 'To start', order: 'quote' },
  { id: 'cutting', label: 'Cutting', order: 'cutting' },
  { id: 'sewing', label: 'Sewing', order: 'sewing' },
  { id: 'finishing', label: 'Finishing', order: 'sewing' },
  { id: 'checking', label: 'Fitting and checking', order: 'fitting' },
  { id: 'ready', label: 'Ready', order: 'ready' },
];

export type OpKind = 'cut' | 'prepare' | 'sew' | 'finish' | 'check';

export const OP_KINDS: { id: OpKind; label: string }[] = [
  { id: 'cut', label: 'Cut' },
  { id: 'prepare', label: 'Prepare' },
  { id: 'sew', label: 'Sew' },
  { id: 'finish', label: 'Finish' },
  { id: 'check', label: 'Check' },
];

export interface Operation {
  id: string;
  kind: OpKind;
  /** what to do, in the workshop's words: "Sew the shoulder seams" */
  text: string;
  /** which garment of an ensemble ("Buba") */
  garment?: string;
  /** a fair time for a trained hand, minutes */
  minutes: number;
  done?: boolean;
  /** staff id */
  by?: string;
  doneAt?: string;
}

export interface JobPiece {
  garment: string;
  name: string;
  cut: number;
  pair: boolean;
  /** the cutting line, small and simplified, for the sewing order sheet */
  outline: Vec2[];
}

export interface JobMaterial {
  /** cloth or trim name, as the project calls it */
  name: string;
  kind: 'fabric' | 'trim';
  assetId?: string;
  /** what the job takes: mm of cloth (at the width below) or of trim */
  needMm: number;
  widthMm?: number;
  /** what has been taken from stock for it, mm */
  issuedMm?: number;
}

export interface Job {
  id: string;
  title: string;
  garment: string;
  clientName: string;
  clientId?: string;
  orderId?: string;
  project?: string;
  due?: string;
  stage: JobStage;
  /** staff id */
  assignee?: string;
  ops: Operation[];
  pieces: JobPiece[];
  materials: JobMaterial[];
  /** the key measurements, as the sheet prints them, mm */
  measures: { label: string; mm: number }[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type StaffRole = 'apprentice' | 'tailor' | 'cutter' | 'finisher' | 'embroiderer';

export const STAFF_ROLES: { id: StaffRole; label: string }[] = [
  { id: 'apprentice', label: 'Apprentice' },
  { id: 'tailor', label: 'Tailor' },
  { id: 'cutter', label: 'Cutter' },
  { id: 'finisher', label: 'Finisher' },
  { id: 'embroiderer', label: 'Embroiderer' },
];

export interface Staff {
  id: string;
  name: string;
  role: StaffRole;
  phone?: string;
  /** e.g. "second year" */
  note?: string;
  active: boolean;
}

export type StockUnit = 'm' | 'yd' | 'piece' | 'spool';

export interface StockItem {
  id: string;
  kind: 'fabric' | 'trim' | 'notion';
  name: string;
  colour?: string;
  unit: StockUnit;
  qty: number;
  /** cloth width, cm */
  widthCm?: number;
  /** cost per unit */
  cost?: number;
  /** warn when the stock falls to this */
  reorderAt?: number;
  supplier?: string;
  /** the library or project asset this cloth is, so a job finds it */
  assetId?: string;
}

export interface StockMove {
  id: string;
  itemId: string;
  date: string;
  /** + received, - used */
  qty: number;
  jobId?: string;
  note?: string;
}

export interface Workshop {
  staff: Staff[];
  jobs: Job[];
  stock: StockItem[];
  moves: StockMove[];
}

export const EMPTY_WORKSHOP: Workshop = { staff: [], jobs: [], stock: [], moves: [] };

// ---------- the sewing order ----------

/** Seams in the order a tailor sews them, by what their name says. */
const SEAM_ORDER: [RegExp, number, string][] = [
  [/pocket/i, 0, 'pockets'],
  [/dart/i, 1, 'darts'],
  [/yoke/i, 2, 'yokes'],
  [/shoulder/i, 3, 'shoulder seams'],
  [/placket/i, 4, 'plackets'],
  [/collar|neck/i, 5, 'collar to the neckline'],
  [/front armhole|back armhole|armhole|sleeve to/i, 6, 'sleeves into the armholes'],
  [/underarm|side seam|side/i, 7, 'side and underarm seams'],
  [/crotch/i, 7, 'crotch seams'],
  [/outseam|inseam/i, 6, 'leg seams'],
  [/cuff/i, 8, 'cuffs'],
  [/waist|band/i, 8, 'waistband'],
  [/peplum|ruffle|flounce|skirt/i, 8, 'skirt and frills'],
];

const MINUTES: Record<string, number> = { seam: 10, dart: 6, hem: 15, trim: 20, motif: 45, buttonhole: 6, press: 15, check: 10, cut: 8, mark: 10, neck: 20 };

/** "Right shoulder" and "Left shoulder" are one step: "shoulder seams (2)". */
function seamSteps(p: Pattern): { order: number; text: string; count: number }[] {
  const groups = new Map<string, { order: number; text: string; count: number }>();
  for (const s of p.seams) {
    const name = s.name.replace(/^(right|left)\s+/i, '');
    const rule = SEAM_ORDER.find(([re]) => re.test(name));
    const key = rule ? rule[2] : name.toLowerCase();
    const g = groups.get(key) ?? { order: rule ? rule[1] : 7, text: rule ? rule[2] : name.toLowerCase(), count: 0 };
    g.count++;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}

const op = (kind: OpKind, text: string, minutes: number, garment?: string): Operation => ({ id: newId('op'), kind, text, minutes: Math.round(minutes), garment });

/** Every step of making the project, in order, from its pattern, darts, trims, motifs and marks. */
export function sewingOperations(p: Project): Operation[] {
  const worn = wornGarments(p);
  const many = worn.length > 1;
  const out: Operation[] = [];
  // innermost garment first is how they are usually made; each garment start to finish
  for (const g of worn) {
    const pattern = draftProject(g.view);
    const name = many ? g.name : undefined;
    const pcs = printablePieces(pattern);
    if (!pcs.length) continue;
    const pieces = pcs.map((pc) => `${pc.name} ×${pc.cutQuantity}`).join(', ');
    out.push(op('cut', `Cut ${pieces}`, MINUTES.cut * pcs.length, name));
    const darts = pattern.pieces.reduce((n, pc) => n + pc.edges.reduce((k, e) => k + (e.darts?.length ?? 0), 0), 0);
    const notches = pattern.pieces.reduce((n, pc) => n + pc.notches.length, 0);
    const marks = pattern.pieces.flatMap((pc) => pc.marks ?? []);
    out.push(
      op(
        'prepare',
        `Mark ${[notches ? 'notches' : '', darts ? 'dart points' : '', marks.some((m) => m.kind === 'placement') ? 'pocket places' : '', marks.some((m) => m.kind === 'button') ? 'button places' : '', 'the grain'].filter(Boolean).join(', ')}; overlock the cut edges`,
        MINUTES.mark + pcs.length * 3,
        name,
      ),
    );
    if (/collar|placket|facing|cuff|band/i.test(pcs.map((x) => x.name).join(' ')))
      out.push(
        op(
          'prepare',
          `Fuse interfacing on the ${pcs
            .filter((x) => /collar|placket|facing|cuff|band/i.test(x.name))
            .map((x) => x.name.toLowerCase())
            .join(', ')}`,
          15,
          name,
        ),
      );
    const flat = pattern.pieces.filter((pc) => pc.flatOnly);
    for (const pc of flat) out.push(op('sew', `Sew on the ${pc.name.toLowerCase()}${pc.cutQuantity > 1 ? ` (${pc.cutQuantity})` : ''}`, MINUTES.seam * 1.5 * pc.cutQuantity, name));
    if (darts) out.push(op('sew', `Sew the darts (${darts}) and press them`, MINUTES.dart * darts, name));
    for (const s of seamSteps(pattern)) out.push(op('sew', `Sew the ${s.text}${s.count > 1 ? ` (${s.count})` : ''}, press open or overlocked`, MINUTES.seam * s.count, name));
    const neck = pattern.pieces.some((pc) => pc.edges.some((e) => e.kind === 'neck')) && !pattern.seams.some((s) => /collar|neck/i.test(s.name));
    if (neck) out.push(op('finish', 'Finish the neckline with a facing or bias', MINUTES.neck, name));
    for (const t of g.view.trims)
      out.push(op('finish', `Sew ${p.assets[t.assetId]?.name ?? 'trim'} on the ${t.pieceId.split('#')[0]} ${(EDGE_NAMES[t.edgeId] ?? t.edgeId).toLowerCase()}`, MINUTES.trim, name));
    for (const m of g.view.motifs.filter((x) => !x.hidden))
      out.push(op('finish', `Embroider or apply ${p.assets[m.assetId]?.name ?? 'the motif'} on the ${m.pieceId.split('#')[0]}`, MINUTES.motif, name));
    const hems = pattern.pieces.flatMap((pc) => pc.edges.filter((e) => e.kind === 'hem').map(() => pc.name.split(' (')[0].toLowerCase()));
    if (hems.length) out.push(op('finish', `Hem the ${[...new Set(hems)].join(', ')}`, MINUTES.hem * Math.min(4, new Set(hems).size), name));
    const buttons = marks.filter((m) => m.kind === 'button').length;
    if (buttons) out.push(op('finish', `Make ${buttons} buttonholes and sew on the buttons`, MINUTES.buttonhole * buttons, name));
    out.push(op('finish', 'Trim threads and press', MINUTES.press, name));
  }
  out.push(op('check', 'Check against the measurements and the design; try on at the fitting', MINUTES.check * worn.length));
  return out;
}

function simplify(loop: Vec2[], n = 48): Vec2[] {
  if (loop.length <= n) return loop.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) }));
  const step = loop.length / n;
  return Array.from({ length: n }, (_, i) => loop[Math.floor(i * step)]).map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) }));
}

function jobPieces(p: Project): JobPiece[] {
  return wornGarments(p).flatMap((g) =>
    printablePieces(draftProject(g.view)).map((pc: PatternPiece) => ({ garment: g.name, name: pc.name, cut: pc.cutQuantity, pair: pc.mirror === 'mirror-pair', outline: simplify(cuttingLoop(pc)) })),
  );
}

/** Cloth (laid at its usual width, the shorter of open and folded) and trims the project takes. */
export function jobMaterials(p: Project): JobMaterial[] {
  const groups = fabricGroups(p);
  const many = new Set(groups.map((g) => g.garment)).size > 1;
  const cloth: JobMaterial[] = groups.map((g) => {
    const lay = bestLayout(g.pattern, g.defaultWidthMm).best;
    return { name: many ? `${g.name}, ${g.garment.toLowerCase()}` : g.name, kind: 'fabric', assetId: g.assetId, needMm: Math.round(buyAmount(lay.lengthMm).needMm), widthMm: g.defaultWidthMm };
  });
  const trims: JobMaterial[] = wornGarments(p).flatMap((g) =>
    trimNeeds(g.view, draftProject(g.view)).map((t) => ({ name: t.name, kind: 'trim' as const, assetId: t.assetId, needMm: Math.round(t.buyMm) })),
  );
  return [...cloth, ...trims];
}

/** A new job from the project open in the studio (and its client book card and order, when it has them). */
export function jobFromProject(p: Project, book: ClientBook | null, date = today()): Job {
  const client = book?.clients.find((c) => c.id === p.client.bookId);
  const order =
    client?.orders.find((o) => o.project === p.name && o.status !== 'collected' && o.status !== 'cancelled') ?? client?.orders.find((o) => o.status !== 'collected' && o.status !== 'cancelled');
  const m = p.client.measurements;
  const garment = wornGarments(p).length > 1 ? `${projectGarment(p).name} ensemble` : projectGarment(p).name;
  return {
    id: newId('j'),
    title: order?.title ?? p.name,
    garment,
    clientName: client?.name ?? p.client.name,
    clientId: client?.id,
    orderId: order?.id,
    project: p.name,
    due: order?.due,
    stage: 'todo',
    ops: sewingOperations(p),
    pieces: jobPieces(p),
    materials: jobMaterials(p),
    measures: [
      { label: 'Chest', mm: m.chest },
      { label: 'Waist', mm: m.waist },
      { label: 'Hip', mm: m.hip },
      { label: 'Shoulder', mm: m.shoulderWidth },
      { label: 'Neck', mm: m.neck },
      { label: 'Arm', mm: m.armLength },
    ],
    createdAt: date,
    updatedAt: date,
  };
}

// ---------- the board ----------

export const jobMinutes = (j: Job) => j.ops.reduce((s, o) => s + o.minutes, 0);
export const jobDoneMinutes = (j: Job) => j.ops.reduce((s, o) => s + (o.done ? o.minutes : 0), 0);
/** Share of the work done, 0..1, by the time each step takes. */
export const jobProgress = (j: Job) => (jobMinutes(j) ? jobDoneMinutes(j) / jobMinutes(j) : 0);

/** The next step not done yet. */
export const nextOp = (j: Job) => j.ops.find((o) => !o.done);

/** Where the job belongs by its steps: cut done, sewing; all sewing done, finishing; and so on. */
export function stageFromOps(j: Job): JobStage {
  if (!j.ops.length) return j.stage;
  const left = (k: OpKind) => j.ops.some((o) => o.kind === k && !o.done);
  if (j.ops.every((o) => o.done)) return 'ready';
  if (!j.ops.some((o) => o.done)) return 'todo';
  if (left('cut')) return 'cutting';
  if (left('prepare') || left('sew')) return 'sewing';
  if (left('finish')) return 'finishing';
  return 'checking';
}

/** Tick a step done (or not), and move the job to the stage its steps say. */
export function tickOp(j: Job, opId: string, done: boolean, by?: string, date = today()): Job {
  const ops = j.ops.map((o) => (o.id === opId ? { ...o, done, by: done ? (by ?? o.by) : undefined, doneAt: done ? date : undefined } : o));
  const next = { ...j, ops, updatedAt: date };
  return { ...next, stage: stageFromOps(next) };
}

/** The client book with a job's order set to the status matching this stage. */
function syncOrder(book: ClientBook, job: Job, stage: JobStage, date: string): ClientBook {
  if (!job.orderId) return book;
  const status = JOB_STAGES.find((s) => s.id === stage)!.order;
  return { ...book, clients: book.clients.map((c) => (c.id !== job.clientId ? c : { ...c, updatedAt: date, orders: c.orders.map((o) => (o.id === job.orderId ? { ...o, status } : o)) })) };
}

/** Tick a step done (or not); when that moves the job to another stage its order moves with it. */
export function tickJob(w: Workshop, book: ClientBook, jobId: string, opId: string, done: boolean, by?: string, date = today()): { workshop: Workshop; book: ClientBook } {
  const job = w.jobs.find((j) => j.id === jobId);
  if (!job) return { workshop: w, book };
  const next = tickOp(job, opId, done, by, date);
  const workshop = { ...w, jobs: w.jobs.map((j) => (j.id === jobId ? next : j)) };
  return { workshop, book: next.stage !== job.stage ? syncOrder(book, next, next.stage, date) : book };
}

/** Move a job on the board, and its client book order with it. */
export function moveJob(w: Workshop, book: ClientBook, jobId: string, stage: JobStage, date = today()): { workshop: Workshop; book: ClientBook } {
  const job = w.jobs.find((j) => j.id === jobId);
  if (!job) return { workshop: w, book };
  const workshop = { ...w, jobs: w.jobs.map((j) => (j.id === jobId ? { ...j, stage, updatedAt: date } : j)) };
  return { workshop, book: syncOrder(book, job, stage, date) };
}

/** Each person's open jobs and the minutes of work left on them, busiest first. */
export function workload(w: Workshop): { staff: Staff; jobs: number; minutesLeft: number }[] {
  return w.staff
    .filter((s) => s.active)
    .map((s) => {
      const mine = w.jobs.filter((j) => j.assignee === s.id && j.stage !== 'ready');
      return { staff: s, jobs: mine.length, minutesLeft: mine.reduce((n, j) => n + jobMinutes(j) - jobDoneMinutes(j), 0) };
    })
    .sort((a, b) => b.minutesLeft - a.minutesLeft);
}

// ---------- stock ----------

export const toMm = (qty: number, unit: StockUnit) => (unit === 'm' ? qty * 1000 : unit === 'yd' ? qty * YARD_MM : qty);
export const fromMm = (mm: number, unit: StockUnit) => (unit === 'm' ? mm / 1000 : unit === 'yd' ? mm / YARD_MM : mm);

export const lowStock = (w: Workshop) => w.stock.filter((s) => s.reorderAt !== undefined && s.reorderAt > 0 && s.qty <= s.reorderAt);

/** The stock item that is this cloth or trim: same asset, else the same name. */
export function stockFor(w: Workshop, m: JobMaterial): StockItem | undefined {
  const name = m.name.toLowerCase();
  return (
    w.stock.find((s) => m.assetId && s.assetId === m.assetId) ?? w.stock.find((s) => s.name.toLowerCase() === name) ?? w.stock.find((s) => name.startsWith(s.name.toLowerCase()) && s.name.length > 3)
  );
}

/** Receive (qty > 0) or use (qty < 0) stock; never below nothing. */
export function moveStock(w: Workshop, itemId: string, qty: number, note?: string, jobId?: string, date = today()): Workshop {
  const item = w.stock.find((s) => s.id === itemId);
  if (!item || !qty) return w;
  const q = Math.max(qty, -item.qty);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    ...w,
    stock: w.stock.map((s) => (s.id === itemId ? { ...s, qty: round(s.qty + q) } : s)),
    moves: [...w.moves, { id: newId('mv'), itemId, date, qty: round(q), jobId, note }],
  };
}

/**
 * Take what a job still needs from stock, material by material. Returns the
 * workshop and what could not be found or was short, for the tailor to buy.
 */
export function issueForJob(w: Workshop, jobId: string, date = today()): { workshop: Workshop; short: string[] } {
  const job = w.jobs.find((j) => j.id === jobId);
  if (!job) return { workshop: w, short: [] };
  let out = w;
  const short: string[] = [];
  const materials = job.materials.map((m) => {
    const left = m.needMm - (m.issuedMm ?? 0);
    if (left <= 0) return m;
    const item = stockFor(out, m);
    if (!item) {
      short.push(`${m.name}: not in stock (${(left / 1000).toFixed(2)} m needed)`);
      return m;
    }
    // a length cannot be counted out of pieces or spools without knowing how long each is
    if (item.unit === 'piece' || item.unit === 'spool') {
      short.push(`${m.name}: stocked by the ${item.unit}, so take ${(left / 1000).toFixed(2)} m out by hand under Stock`);
      return m;
    }
    const want = fromMm(left, item.unit);
    const qty = Math.round(want * 100) / 100;
    const take = Math.min(qty, item.qty);
    if (take < qty) short.push(`${m.name}: ${round2(qty - take)} ${item.unit} short`);
    if (take > 0) out = moveStock(out, item.id, -take, `For ${job.title} (${job.clientName})`, job.id, date);
    return { ...m, issuedMm: (m.issuedMm ?? 0) + toMm(take, item.unit) };
  });
  out = { ...out, jobs: out.jobs.map((j) => (j.id === jobId ? { ...j, materials, updatedAt: date } : j)) };
  return { workshop: out, short };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What the stock is worth at cost. */
export const stockValue = (w: Workshop) => w.stock.reduce((s, i) => s + i.qty * (i.cost ?? 0), 0);

// ---------- the file ----------

export function serializeWorkshop(w: Workshop): string {
  return JSON.stringify({ format: WORKSHOP_FORMAT, formatVersion: WORKSHOP_VERSION, ...w }, null, 1);
}

const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x.filter((y) => y && typeof y === 'object') as T[]) : []);
const n0 = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

/** Read a workshop file or the saved copy. Throws on a file that is not one. */
export function parseWorkshop(text: string): Workshop {
  const raw = JSON.parse(text);
  if (!raw || raw.format !== WORKSHOP_FORMAT) throw new Error('This file is not a Scarcies Studio workshop file.');
  if (n0(raw.formatVersion) > WORKSHOP_VERSION) throw new Error('This workshop file was saved by a newer version of the app.');
  const stages = new Set(JOB_STAGES.map((s) => s.id));
  return {
    staff: arr<Staff>(raw.staff).map((s) => ({
      ...s,
      id: String(s.id || newId('s')),
      name: String(s.name || 'Staff'),
      role: STAFF_ROLES.some((r) => r.id === s.role) ? s.role : 'apprentice',
      active: s.active !== false,
    })),
    jobs: arr<Job>(raw.jobs).map((j) => ({
      ...j,
      id: String(j.id || newId('j')),
      title: String(j.title || 'Job'),
      garment: String(j.garment || ''),
      clientName: String(j.clientName || ''),
      stage: stages.has(j.stage) ? j.stage : 'todo',
      ops: arr<Operation>(j.ops).map((o) => ({ ...o, minutes: n0(o.minutes), kind: OP_KINDS.some((k) => k.id === o.kind) ? o.kind : 'sew' })),
      pieces: arr<JobPiece>(j.pieces),
      materials: arr<JobMaterial>(j.materials).map((m) => ({ ...m, needMm: n0(m.needMm) })),
      measures: arr<{ label: string; mm: number }>(j.measures),
      createdAt: String(j.createdAt || today()),
      updatedAt: String(j.updatedAt || j.createdAt || today()),
    })),
    stock: arr<StockItem>(raw.stock).map((s) => ({
      ...s,
      id: String(s.id || newId('st')),
      name: String(s.name || 'Item'),
      qty: n0(s.qty),
      unit: (['m', 'yd', 'piece', 'spool'] as StockUnit[]).includes(s.unit) ? s.unit : 'm',
      kind: s.kind === 'trim' || s.kind === 'notion' ? s.kind : 'fabric',
    })),
    moves: arr<StockMove>(raw.moves).map((m) => ({ ...m, qty: n0(m.qty) })),
  };
}
