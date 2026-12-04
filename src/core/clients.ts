// The client book: everyone the workshop sews for, their measurement card,
// how to reach them, and their orders. Kept on this computer only (the app is
// offline); File > Client book can back it up to a file and read it back.
// The pure parts (records, money, search, merge) live here and are tested.

import { DEFAULT_MEASUREMENTS, Measurements, Unit, MEASUREMENT_INFO } from './measurements';

export const CLIENT_BOOK_FORMAT = 'scarcies-studio-clients';
export const CLIENT_BOOK_VERSION = 1;

export type OrderStatus = 'quote' | 'cutting' | 'sewing' | 'fitting' | 'ready' | 'collected' | 'cancelled';

export const ORDER_STATUSES: { id: OrderStatus; label: string }[] = [
  { id: 'quote', label: 'Quote given' },
  { id: 'cutting', label: 'Cutting' },
  { id: 'sewing', label: 'Sewing' },
  { id: 'fitting', label: 'Fitting' },
  { id: 'ready', label: 'Ready' },
  { id: 'collected', label: 'Collected' },
  { id: 'cancelled', label: 'Cancelled' },
];

/** Still in the workshop: not collected and not cancelled. */
export const isOpen = (o: Order) => o.status !== 'collected' && o.status !== 'cancelled';

export interface Payment {
  date: string;
  amount: number;
  note?: string;
}

export interface Order {
  id: string;
  /** what is being made, e.g. "Kaftan for the wedding" */
  title: string;
  /** garment from the app, when it was made here (the template name) */
  garment?: string;
  /** the project file name it was designed in, to find it again */
  project?: string;
  /** who brings the cloth, and what it is */
  fabric?: string;
  status: OrderStatus;
  /** when the order was taken, YYYY-MM-DD */
  date: string;
  /** promised for, YYYY-MM-DD */
  due?: string;
  /** agreed price */
  price: number;
  payments: Payment[];
  /** the quote's lines, as worked out in the fabric and price calculator */
  quote?: string[];
  notes?: string;
}

export interface Client {
  id: string;
  name: string;
  phone?: string;
  /** a second contact: email, or a relative's phone */
  other?: string;
  address?: string;
  notes?: string;
  unit: Unit;
  measurements: Measurements;
  /** when the measurements were last taken, YYYY-MM-DD */
  measuredAt?: string;
  createdAt: string;
  updatedAt: string;
  orders: Order[];
}

export interface ClientBook {
  clients: Client[];
  /** the money sign on prices, e.g. "Le" */
  currency: string;
}

export const EMPTY_BOOK: ClientBook = { clients: [], currency: 'Le' };

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let seq = 0;
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function newClient(name: string, from?: { unit: Unit; measurements: Measurements }, date = today()): Client {
  return {
    id: newId('c'),
    name: name.trim() || 'New client',
    unit: from?.unit ?? 'cm',
    measurements: { ...(from?.measurements ?? DEFAULT_MEASUREMENTS) },
    measuredAt: from ? date : undefined,
    createdAt: date,
    updatedAt: date,
    orders: [],
  };
}

export function newOrder(title: string, date = today()): Order {
  return { id: newId('o'), title: title.trim() || 'New order', status: 'quote', date, price: 0, payments: [] };
}

// ---------- money ----------

export const paid = (o: Order) => o.payments.reduce((s, p) => s + (Number.isFinite(p.amount) ? p.amount : 0), 0);
/** What the client still owes on an order (never below 0; a cancelled order owes nothing). */
export const balance = (o: Order) => (o.status === 'cancelled' ? 0 : Math.max(0, o.price - paid(o)));
export const clientBalance = (c: Client) => c.orders.reduce((s, o) => s + balance(o), 0);

/** A price as the workshop writes it: the currency sign, thousands grouped, no decimals unless needed. */
export function money(n: number, currency: string): string {
  const v = Math.round(n * 100) / 100;
  const s = v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${s}` : s;
}

// ---------- the workshop's view ----------

/** Days from `from` to `due` (negative when late). */
export function daysUntil(due: string, from = today()): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${due}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export interface DueOrder {
  client: Client;
  order: Order;
  days: number;
}

/** Open orders with a due date, soonest (or most overdue) first. */
export function dueOrders(book: ClientBook, from = today()): DueOrder[] {
  const out: DueOrder[] = [];
  for (const client of book.clients) for (const order of client.orders) if (isOpen(order) && order.due) out.push({ client, order, days: daysUntil(order.due, from) });
  return out.sort((a, b) => a.days - b.days);
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Clients whose name, phone, contact, notes or order titles hold every word of the query, by name. */
export function searchClients(book: ClientBook, q: string): Client[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = [...book.clients].sort((a, b) => a.name.localeCompare(b.name));
  if (!words.length) return list;
  return list.filter((c) => {
    const hay = fold([c.name, c.phone, c.other, c.address, c.notes, ...c.orders.map((o) => `${o.title} ${o.garment ?? ''}`)].filter(Boolean).join(' '));
    const digits = (c.phone ?? '').replace(/\D/g, '');
    return words.every((w) => hay.includes(w) || (/^\d{3,}$/.test(w) && digits.includes(w)));
  });
}

// ---------- the file ----------

export function serializeBook(book: ClientBook): string {
  return JSON.stringify({ format: CLIENT_BOOK_FORMAT, formatVersion: CLIENT_BOOK_VERSION, ...book }, null, 1);
}

const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x : undefined);
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const MEASURE_KEYS = new Set<string>(MEASUREMENT_INFO.map((i) => i.key));

function cleanMeasurements(x: unknown): Measurements {
  const m: Measurements = { ...DEFAULT_MEASUREMENTS };
  if (x && typeof x === 'object')
    for (const [k, val] of Object.entries(x)) if (MEASURE_KEYS.has(k) && typeof val === 'number' && Number.isFinite(val) && val > 0) (m as unknown as Record<string, number>)[k] = val;
  return m;
}

function cleanOrder(x: Record<string, unknown>): Order {
  const status = ORDER_STATUSES.some((s) => s.id === x.status) ? (x.status as OrderStatus) : 'quote';
  return {
    id: str(x.id) ?? newId('o'),
    title: str(x.title) ?? 'Order',
    garment: str(x.garment),
    project: str(x.project),
    fabric: str(x.fabric),
    status,
    date: str(x.date) ?? today(),
    due: str(x.due),
    price: num(x.price),
    payments: Array.isArray(x.payments) ? x.payments.filter((p) => p && typeof p === 'object').map((p) => ({ date: str(p.date) ?? today(), amount: num(p.amount), note: str(p.note) })) : [],
    quote: Array.isArray(x.quote) ? x.quote.filter((l): l is string => typeof l === 'string') : undefined,
    notes: str(x.notes),
  };
}

/** Read a client book file (or the saved copy). Throws on a file that is not one. */
export function parseBook(text: string): ClientBook {
  const raw = JSON.parse(text);
  if (!raw || raw.format !== CLIENT_BOOK_FORMAT) throw new Error('This file is not a Scarcies Studio client book.');
  if (num(raw.formatVersion) > CLIENT_BOOK_VERSION) throw new Error('This client book was saved by a newer version of the app. Update the app to open it.');
  const clients: Client[] = (Array.isArray(raw.clients) ? raw.clients : [])
    .filter((c: unknown) => c && typeof c === 'object')
    .map((c: Record<string, unknown>) => ({
      id: str(c.id) ?? newId('c'),
      name: str(c.name) ?? 'Client',
      phone: str(c.phone),
      other: str(c.other),
      address: str(c.address),
      notes: str(c.notes),
      unit: c.unit === 'in' ? 'in' : 'cm',
      measurements: cleanMeasurements(c.measurements),
      measuredAt: str(c.measuredAt),
      createdAt: str(c.createdAt) ?? today(),
      updatedAt: str(c.updatedAt) ?? str(c.createdAt) ?? today(),
      orders: (Array.isArray(c.orders) ? c.orders : []).filter((o: unknown) => o && typeof o === 'object').map(cleanOrder),
    }));
  return { clients, currency: typeof raw.currency === 'string' ? raw.currency : EMPTY_BOOK.currency };
}

/**
 * Bring a backup into the book. A client with the same id is replaced by the
 * newer of the two (by updatedAt); everyone else is added. Returns the new book
 * and how many were added and updated.
 */
export function mergeBooks(into: ClientBook, from: ClientBook): { book: ClientBook; added: number; updated: number } {
  const clients = [...into.clients];
  let added = 0;
  let updated = 0;
  for (const c of from.clients) {
    const at = clients.findIndex((x) => x.id === c.id);
    if (at < 0) (clients.push(c), added++);
    else if (c.updatedAt > clients[at].updatedAt) ((clients[at] = c), updated++);
  }
  return { book: { ...into, clients }, added, updated };
}
