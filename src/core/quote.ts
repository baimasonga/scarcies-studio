// The fabric-needed and price calculator: how much of each cloth a project
// takes (laid out at the cloth's width), what the trims and notions cost, and
// the labour and margin on top, to a price for the client. Pure, so it is
// tested; the dialog (ui/QuoteDialog.tsx) only gathers the inputs.

import { Pattern } from './pattern';
import { Project, draftProject, fabricFor, wornGarments } from './project';
import { BuyAmount, BuyOptions, DEFAULT_BUY, FabricLayout, YARD_MM, bestLayout, buyAmount, layoutOnFabric, LayoutFold, nominalWidth } from './fabricLayout';
import { materialById } from '../library';
import { trimNeeds } from '../export/notions';
import { money } from './clients';

/** One cloth one garment of the project is cut from: the main fabric, or a Fabric Fill on some pieces. */
export interface FabricGroup {
  /** garment index (0 main, 1.. ensemble parts) and asset, e.g. "0|fabric:sunburst-wax" */
  key: string;
  garment: string;
  /** the cloth's name, from the asset (and the library material, when one is chosen) */
  name: string;
  assetId: string;
  pieces: string[];
  pattern: Pattern;
  /** a sensible width to start from: the library material's, else 45" (115 cm) */
  defaultWidthMm: number;
}

const DEFAULT_WIDTH_MM = 1143; // 45"

/** Every cloth the project's garments are cut from, one group per garment and cloth. */
export function fabricGroups(p: Project): FabricGroup[] {
  const out: FabricGroup[] = [];
  const worn = wornGarments(p);
  // main garment first, then what is worn under it
  for (const g of [...worn].sort((a, b) => a.index - b.index)) {
    const pattern = draftProject(g.view);
    const by = new Map<string, string[]>();
    for (const piece of pattern.pieces) {
      const assetId = fabricFor(g.view, piece.id).assetId;
      by.set(assetId, [...(by.get(assetId) ?? []), piece.id]);
    }
    for (const [assetId, ids] of by) {
      const f = g.view.fabric.assetId === assetId ? g.view.fabric : undefined;
      const mat = f?.materialId ? materialById(f.materialId) : undefined;
      const assetName = p.assets[assetId]?.name ?? assetId.replace(/^fabric:/, '');
      const widthCm = mat?.widthCm?.[0] ?? 0;
      out.push({
        key: `${g.index}|${assetId}`,
        garment: g.name,
        name: mat ? `${assetName} (${mat.name.replace(/ \(.*\)$/, '')})` : assetName,
        assetId,
        pieces: [...new Set(ids.map((id) => id.split('#')[0]))],
        pattern: { ...pattern, pieces: pattern.pieces.filter((x) => ids.includes(x.id)) },
        // strip-woven cloth gives the width of one strip: lay it as joined cloth of the usual width
        defaultWidthMm: widthCm >= 80 ? nominalWidth(widthCm * 10) : DEFAULT_WIDTH_MM,
      });
    }
  }
  return out;
}

export type PricePer = 'm' | 'yd' | 'piece';

export interface FabricChoice {
  widthMm: number;
  /** 'auto' takes the shorter of open and folded */
  fold: LayoutFold | 'auto';
  oneWay: boolean;
  /** the client brings this cloth: it is measured but not charged */
  supplied: boolean;
  price: number;
  per: PricePer;
  /** yards in one "piece" when sold by the piece (Ankara: 6) */
  pieceYards: number;
}

export const defaultChoice = (g: FabricGroup): FabricChoice => ({ widthMm: g.defaultWidthMm, fold: 'auto', oneWay: false, supplied: false, price: 0, per: 'yd', pieceYards: 6 });

export interface FabricNeed {
  group: FabricGroup;
  choice: FabricChoice;
  layout: FabricLayout;
  buy: BuyAmount;
  /** pieces to buy when sold by the piece */
  pieces: number;
  cost: number;
}

export function fabricNeed(group: FabricGroup, choice: FabricChoice, buyOpts: BuyOptions = DEFAULT_BUY): FabricNeed {
  const layout = choice.fold === 'auto' ? bestLayout(group.pattern, choice.widthMm, choice.oneWay).best : layoutOnFabric(group.pattern, { widthMm: choice.widthMm, fold: choice.fold, oneWay: choice.oneWay });
  const buy = buyAmount(layout.lengthMm, buyOpts);
  const pieces = Math.max(1, Math.ceil(buy.yards / Math.max(0.5, choice.pieceYards) - 1e-9));
  const cost = choice.supplied ? 0 : choice.per === 'm' ? buy.metres * choice.price : choice.per === 'yd' ? buy.yards * choice.price : pieces * choice.price;
  return { group, choice, layout, buy, pieces, cost };
}

export interface ExtraLine {
  label: string;
  amount: number;
}

/** The workshop's usual rates, kept between quotes. */
export interface ShopRates {
  /** printed at the top of a quote */
  shopName: string;
  shopContact: string;
  labourPerHour: number;
  overheadPct: number;
  profitPct: number;
  depositPct: number;
  /** round the price up to a multiple of this (0: do not round) */
  roundTo: number;
  /** price per metre of each trim, by name */
  trimPrices: Record<string, number>;
  /** last price used for each cloth, by name */
  fabricPrices: Record<string, { price: number; per: PricePer }>;
  /** notions most garments take, offered on every new quote */
  extras: ExtraLine[];
}

export const DEFAULT_RATES: ShopRates = {
  shopName: '',
  shopContact: '',
  labourPerHour: 0,
  overheadPct: 10,
  profitPct: 20,
  depositPct: 50,
  roundTo: 5,
  trimPrices: {},
  fabricPrices: {},
  extras: [
    { label: 'Thread', amount: 0 },
    { label: 'Interfacing', amount: 0 },
    { label: 'Buttons or zip', amount: 0 },
  ],
};

export interface QuoteInput {
  fabrics: FabricNeed[];
  trims: { name: string; buyMm: number; pricePerM: number }[];
  extras: ExtraLine[];
  labourHours: number;
  rates: ShopRates;
  /** a fixed labour charge instead of hours x rate; 0 or absent uses hours */
  labourFixed?: number;
}

export interface QuoteLine {
  label: string;
  detail: string;
  amount: number;
}

export interface Quote {
  lines: QuoteLine[];
  materials: number;
  labour: number;
  overhead: number;
  profit: number;
  /** materials + labour + overhead + profit, rounded up to rates.roundTo */
  total: number;
  deposit: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function priceQuote(q: QuoteInput): Quote {
  const lines: QuoteLine[] = [];
  for (const f of q.fabrics) {
    const amt = f.choice.per === 'piece' ? `${f.pieces} piece${f.pieces > 1 ? 's' : ''} of ${f.choice.pieceYards} yd` : f.choice.per === 'm' ? `${f.buy.metres.toFixed(1)} m` : `${f.buy.yards} yd`;
    lines.push({
      label: `${f.group.name}${q.fabrics.some((x) => x.group.garment !== f.group.garment) ? `, ${f.group.garment.toLowerCase()}` : ''}`,
      detail: f.choice.supplied ? `${amt}, client brings` : `${amt} at ${f.choice.price} per ${f.choice.per === 'piece' ? 'piece' : f.choice.per}`,
      amount: r2(f.cost),
    });
  }
  for (const t of q.trims) if (t.pricePerM > 0) lines.push({ label: t.name, detail: `${(t.buyMm / 1000).toFixed(1)} m at ${t.pricePerM} per m`, amount: r2((t.buyMm / 1000) * t.pricePerM) });
  for (const e of q.extras) if (e.amount) lines.push({ label: e.label, detail: '', amount: r2(e.amount) });
  const materials = r2(lines.reduce((s, l) => s + l.amount, 0));
  const labour = r2(q.labourFixed && q.labourFixed > 0 ? q.labourFixed : q.labourHours * q.rates.labourPerHour);
  const overhead = r2(((materials + labour) * q.rates.overheadPct) / 100);
  const profit = r2(((materials + labour + overhead) * q.rates.profitPct) / 100);
  const raw = materials + labour + overhead + profit;
  const step = q.rates.roundTo > 0 ? q.rates.roundTo : 0;
  const total = step ? Math.ceil(raw / step - 1e-9) * step : r2(raw);
  const deposit = step ? Math.ceil((total * q.rates.depositPct) / 100 / step - 1e-9) * step : r2((total * q.rates.depositPct) / 100);
  return { lines, materials, labour, overhead, profit, total, deposit: Math.min(deposit, total) };
}

/** The trims to buy for every garment of the project, priced from the shop's list. */
export function projectTrims(p: Project, rates: ShopRates): QuoteInput['trims'] {
  const out = new Map<string, { name: string; buyMm: number; pricePerM: number }>();
  for (const g of wornGarments(p))
    for (const t of trimNeeds(g.view, draftProject(g.view))) {
      const cur = out.get(t.name) ?? { name: t.name, buyMm: 0, pricePerM: rates.trimPrices[t.name] ?? 0 };
      cur.buyMm += t.buyMm;
      out.set(t.name, cur);
    }
  return [...out.values()];
}

/** The quote as lines of text, kept on the client's order. */
export function quoteText(q: Quote, currency: string, labourNote: string): string[] {
  const m = (n: number) => money(n, currency);
  return [
    ...q.lines.map((l) => `${l.label}${l.detail ? ` (${l.detail})` : ''}: ${m(l.amount)}`),
    `Labour${labourNote ? ` (${labourNote})` : ''}: ${m(q.labour)}`,
    `Workshop costs: ${m(q.overhead)}`,
    `Margin: ${m(q.profit)}`,
    `Price: ${m(q.total)}, deposit ${m(q.deposit)}`,
  ];
}

/** Hours a tailor typically takes to cut and sew each garment, a starting point for labour. */
export const TYPICAL_HOURS: Record<string, number> = { kaftan: 6, 'iro-buba': 8, shirt: 7, agbada: 16, sokoto: 4, parts: 8 };

export function typicalHours(p: Project): number {
  return wornGarments(p).reduce((s, g) => s + (TYPICAL_HOURS[g.view.template.garment] ?? 6), 0);
}

export const yardsToMm = (yd: number) => yd * YARD_MM;
