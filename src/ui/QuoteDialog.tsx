// Clients > Fabric and price: how much of each cloth to buy for the open
// project (its pieces laid on the cloth at the cloth's width), then trims,
// notions, labour and margin to a price and deposit for the client.

import { useEffect, useMemo, useState } from 'react';
import { Project } from '../core/project';
import { FabricChoice, FabricGroup, FabricNeed, PricePer, Quote, ShopRates, defaultChoice, fabricGroups, fabricNeed, priceQuote, projectTrims, typicalHours } from '../core/quote';
import { COMMON_WIDTHS_MM, DEFAULT_BUY, FabricLayout, bestLayout, buyAmount } from '../core/fabricLayout';
import { money } from '../core/clients';
import { Unit } from '../core/measurements';

export interface QuoteResult {
  quote: Quote;
  fabrics: FabricNeed[];
  labourNote: string;
  /** one line about the cloth, for the order card */
  fabricText: string;
}

interface Props {
  project: Project;
  unit: Unit;
  currency: string;
  rates: ShopRates;
  onRates(r: ShopRates): void;
  /** who the quote is for, and the order it fills in when opened from one */
  clientName: string;
  orderTitle?: string;
  onSaveToOrder(r: QuoteResult): void;
  onPdf(r: QuoteResult): void;
  onClose(): void;
}

const widthLabel = (mm: number) => `${Math.round(mm / 10)} cm (${Math.round(mm / 25.4)}")`;
const lenText = (mm: number, unit: Unit) => (unit === 'in' ? `${(mm / 914.4).toFixed(2)} yd` : `${(mm / 1000).toFixed(2)} m`);

export function QuoteDialog({ project, unit, currency, rates, onRates, clientName, orderTitle, onSaveToOrder, onPdf, onClose }: Props) {
  const groups = useMemo(() => fabricGroups(project), [project]);
  const [choices, setChoices] = useState<Record<string, FabricChoice>>(() =>
    Object.fromEntries(
      groups.map((g) => {
        const last = rates.fabricPrices[g.name];
        return [g.key, { ...defaultChoice(g), ...(last ? { price: last.price, per: last.per } : {}) }];
      }),
    ),
  );
  const [trimPrices, setTrimPrices] = useState<Record<string, number>>(rates.trimPrices);
  const [extras, setExtras] = useState(() => rates.extras.map((e) => ({ ...e })));
  const [hours, setHours] = useState(() => typicalHours(project));
  const [fixed, setFixed] = useState(0);
  const [shown, setShown] = useState<string | null>(groups[0]?.key ?? null);

  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose]);

  const needs = useMemo(() => groups.map((g) => fabricNeed(g, choices[g.key] ?? defaultChoice(g))), [groups, choices]);
  const trims = useMemo(() => projectTrims(project, { ...rates, trimPrices }), [project, rates, trimPrices]);
  const quote = useMemo(() => priceQuote({ fabrics: needs, trims, extras, labourHours: hours, labourFixed: fixed, rates }), [needs, trims, extras, hours, fixed, rates]);
  const m = (n: number) => money(n, currency);
  const labourNote = fixed > 0 ? 'agreed' : `${hours} h at ${rates.labourPerHour} per hour`;
  const fabricText = needs.map((n) => `${n.group.name}: ${n.buy.yards} yd / ${n.buy.metres.toFixed(1)} m at ${widthLabel(n.choice.widthMm)}${n.choice.supplied ? ', client brings' : ''}`).join('; ');
  const result: QuoteResult = { quote, fabrics: needs, labourNote, fabricText };

  const setChoice = (key: string, patch: Partial<FabricChoice>) => setChoices((c) => ({ ...c, [key]: { ...c[key], ...patch } }));
  const remember = () =>
    onRates({
      ...rates,
      trimPrices: { ...rates.trimPrices, ...trimPrices },
      extras: extras.map((e) => ({ ...e })),
      fabricPrices: { ...rates.fabricPrices, ...Object.fromEntries(needs.filter((n) => !n.choice.supplied && n.choice.price > 0).map((n) => [n.group.name, { price: n.choice.price, per: n.choice.per }])) },
    });
  const rate = (k: keyof ShopRates, v: number | string) => onRates({ ...rates, [k]: v });
  const shownNeed = needs.find((n) => n.group.key === shown) ?? needs[0];

  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib quotedlg" role="dialog" aria-label="Fabric and price" data-testid="quote-dialog">
        <div className="lib-head">
          <h2>Fabric and price</h2>
          <span className="sub">
            {project.name} · for {clientName}
            {orderTitle ? ` · order "${orderTitle}"` : ''}
          </span>
          <span className="spacer" />
          <button className="x" onClick={onClose} aria-label="Close fabric and price">
            ×
          </button>
        </div>
        <div className="quote-body">
          <section className="quote-fabric">
            <h3>Cloth to buy</h3>
            {needs.length === 0 && <p className="sub">This project has no pieces yet. Add parts to the garment first.</p>}
            {needs.map((n) => (
              <FabricCard key={n.group.key} need={n} unit={unit} currency={currency} shown={shownNeed?.group.key === n.group.key} onShow={() => setShown(n.group.key)} onChange={(p) => setChoice(n.group.key, p)} />
            ))}
            {shownNeed && shownNeed.layout.placed.length > 0 && <LayoutPicture layout={shownNeed.layout} unit={unit} title={`${shownNeed.group.name}, ${shownNeed.group.garment.toLowerCase()}`} />}
            <p className="sub">
              The pieces are laid with their grainline along the selvedge, about 5 mm apart and 1.5 cm in from each selvedge, to work out the length. Lay the real pieces on the real cloth before cutting. The length to buy adds {DEFAULT_BUY.shrinkPct}% for shrinking when the cloth is washed first, and {DEFAULT_BUY.extraMm / 10} cm for straightening the ends.
            </p>
          </section>
          <section className="quote-price">
            <h3>Price</h3>
            <table className="quote-lines" data-testid="quote-lines">
              <tbody>
                {needs.map((n) => (
                  <tr key={n.group.key}>
                    <td>
                      {n.group.name}
                      <small>{n.choice.supplied ? 'client brings it' : n.choice.per === 'piece' ? `${n.pieces} piece${n.pieces > 1 ? 's' : ''} of ${n.choice.pieceYards} yd` : n.choice.per === 'm' ? `${n.buy.metres.toFixed(1)} m` : `${n.buy.yards} yd`}</small>
                    </td>
                    <td className="num">{m(n.cost)}</td>
                  </tr>
                ))}
                {trims.map((t) => (
                  <tr key={t.name}>
                    <td>
                      {t.name}
                      <small>{(t.buyMm / 1000).toFixed(1)} m at</small>
                      <input className="qnum" type="number" min={0} value={trimPrices[t.name] || ''} placeholder="0" onChange={(e) => setTrimPrices({ ...trimPrices, [t.name]: Math.max(0, Number(e.target.value) || 0) })} aria-label={`${t.name} price per metre`} />
                      <small>per m</small>
                    </td>
                    <td className="num">{m((t.buyMm / 1000) * (trimPrices[t.name] ?? 0))}</td>
                  </tr>
                ))}
                {extras.map((x, i) => (
                  <tr key={i}>
                    <td>
                      <input className="qlabel" value={x.label} onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} aria-label="Item" />
                      <button className="x" aria-label={`Remove ${x.label}`} onClick={() => setExtras(extras.filter((_, j) => j !== i))}>
                        ×
                      </button>
                    </td>
                    <td className="num">
                      <input className="qnum" type="number" min={0} value={x.amount || ''} placeholder="0" onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, amount: Math.max(0, Number(e.target.value) || 0) } : y)))} aria-label={`${x.label} cost`} data-testid="quote-extra" />
                    </td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2}>
                    <button className="link" onClick={() => setExtras([...extras, { label: 'Embroidery', amount: 0 }])}>
                      + Add an item (embroidery, lining, beads…)
                    </button>
                  </td>
                </tr>
                <tr className="sum">
                  <td>Materials</td>
                  <td className="num">{m(quote.materials)}</td>
                </tr>
                <tr>
                  <td>
                    Labour
                    <span className="qrow">
                      <input className="qnum" type="number" min={0} step={0.5} value={hours || ''} placeholder="0" onChange={(e) => setHours(Math.max(0, Number(e.target.value) || 0))} aria-label="Hours" data-testid="quote-hours" /> h at
                      <input className="qnum" type="number" min={0} value={rates.labourPerHour || ''} placeholder="0" onChange={(e) => rate('labourPerHour', Math.max(0, Number(e.target.value) || 0))} aria-label="Rate per hour" data-testid="quote-rate" /> per hour, or agreed
                      <input className="qnum" type="number" min={0} value={fixed || ''} placeholder="—" onChange={(e) => setFixed(Math.max(0, Number(e.target.value) || 0))} aria-label="Agreed labour charge" />
                    </span>
                  </td>
                  <td className="num">{m(quote.labour)}</td>
                </tr>
                <tr>
                  <td>
                    Workshop costs (light, rent, machine)
                    <Pct value={rates.overheadPct} onChange={(v) => rate('overheadPct', v)} label="Workshop costs percent" />
                  </td>
                  <td className="num">{m(quote.overhead)}</td>
                </tr>
                <tr>
                  <td>
                    Margin
                    <Pct value={rates.profitPct} onChange={(v) => rate('profitPct', v)} label="Margin percent" />
                  </td>
                  <td className="num">{m(quote.profit)}</td>
                </tr>
                <tr className="total">
                  <td>
                    Price to the client
                    <span className="qrow">
                      rounded up to
                      <input className="qnum" type="number" min={0} value={rates.roundTo || ''} placeholder="0" onChange={(e) => rate('roundTo', Math.max(0, Number(e.target.value) || 0))} aria-label="Round to" />
                    </span>
                  </td>
                  <td className="num" data-testid="quote-total">
                    {m(quote.total)}
                  </td>
                </tr>
                <tr>
                  <td>
                    Deposit to start
                    <Pct value={rates.depositPct} onChange={(v) => rate('depositPct', Math.min(100, v))} label="Deposit percent" />
                  </td>
                  <td className="num" data-testid="quote-deposit">
                    {m(quote.deposit)}
                  </td>
                </tr>
              </tbody>
            </table>
            <details className="quote-shop">
              <summary>Workshop name on the quote</summary>
              <label className="field">
                <span className="field-label">Workshop</span>
                <input value={rates.shopName} placeholder="e.g. Scarcies Tailoring" onChange={(e) => rate('shopName', e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Phone or address</span>
                <input value={rates.shopContact} onChange={(e) => rate('shopContact', e.target.value)} />
              </label>
            </details>
            <div className="quote-actions">
              <button onClick={() => (remember(), onPdf(result))} data-testid="quote-pdf">
                Save quote PDF…
              </button>
              <button className="primary" onClick={() => (remember(), onSaveToOrder(result))} data-testid="quote-save">
                {orderTitle ? 'Put this price on the order' : `Add as an order for ${clientName}`}
              </button>
            </div>
            <p className="sub">Prices you type are remembered for the next quote.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Pct({ value, onChange, label }: { value: number; onChange(v: number): void; label: string }) {
  return (
    <span className="qrow">
      <input className="qnum" type="number" min={0} value={value} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} aria-label={label} />%
    </span>
  );
}

function FabricCard({ need, unit, currency, shown, onShow, onChange }: { need: FabricNeed; unit: Unit; currency: string; shown: boolean; onShow(): void; onChange(p: Partial<FabricChoice>): void }) {
  const { group: g, choice: c, layout, buy } = need;
  const preset = COMMON_WIDTHS_MM.includes(c.widthMm);
  const compare = useMemo(() => COMMON_WIDTHS_MM.map((w) => ({ w, yd: buyAmount(bestLayout(g.pattern, w, c.oneWay).best.lengthMm).yards })), [g, c.oneWay]);
  return (
    <div className={`qfab ${shown ? 'on' : ''}`} data-testid="quote-fabric">
      <div className="qfab-head" onClick={onShow}>
        <b>{g.name}</b>
        <small>
          {g.garment} · {g.pieces.length} piece{g.pieces.length > 1 ? 's' : ''}
        </small>
        <span className="spacer" />
        <span className="qbuy" data-testid="quote-buy">
          Buy {buy.yards} yd <small>({buy.metres.toFixed(1)} m)</small>
        </span>
      </div>
      <div className="qfab-row">
        <label>
          Width
          <select value={preset ? c.widthMm : 'other'} onChange={(e) => e.target.value !== 'other' && onChange({ widthMm: Number(e.target.value) })} aria-label="Cloth width" data-testid="quote-width">
            {COMMON_WIDTHS_MM.map((w) => (
              <option key={w} value={w}>
                {widthLabel(w)}
              </option>
            ))}
            <option value="other">{preset ? 'Other…' : widthLabel(c.widthMm)}</option>
          </select>
          {!preset && (
            <input
              className="qnum"
              type="number"
              min={unit === 'in' ? 20 : 50}
              value={unit === 'in' ? Math.round(c.widthMm / 25.4) : Math.round(c.widthMm / 10)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v > 0) onChange({ widthMm: Math.min(3200, Math.max(400, unit === 'in' ? v * 25.4 : v * 10)) });
              }}
              aria-label={`Cloth width in ${unit}`}
            />
          )}
          {preset && (
            <button className="link" onClick={() => onChange({ widthMm: c.widthMm + 1 })} title="Type the width measured on the bolt">
              other width…
            </button>
          )}
        </label>
        <label>
          Lay
          <select value={c.fold} onChange={(e) => onChange({ fold: e.target.value as FabricChoice['fold'] })} aria-label="How the cloth is laid">
            <option value="auto">Shortest way</option>
            <option value="folded">Folded, selvedges together</option>
            <option value="open">Open, one layer</option>
          </select>
        </label>
        <label title="A one-way print, or velvet and other pile: every piece must point the same way up">
          <input type="checkbox" checked={c.oneWay} onChange={(e) => onChange({ oneWay: e.target.checked })} /> One-way print
        </label>
      </div>
      <div className="qfab-row">
        <label title="The client brings the cloth: measured, but not charged">
          <input type="checkbox" checked={c.supplied} onChange={(e) => onChange({ supplied: e.target.checked })} data-testid="quote-supplied" /> Client brings it
        </label>
        {!c.supplied && (
          <label>
            Price {currency}
            <input className="qnum" type="number" min={0} value={c.price || ''} placeholder="0" onChange={(e) => onChange({ price: Math.max(0, Number(e.target.value) || 0) })} aria-label="Cloth price" data-testid="quote-fabric-price" />
            per
            <select value={c.per} onChange={(e) => onChange({ per: e.target.value as PricePer })} aria-label="Sold per">
              <option value="yd">yard</option>
              <option value="m">metre</option>
              <option value="piece">piece</option>
            </select>
            {c.per === 'piece' && (
              <>
                of <input className="qnum" type="number" min={1} value={c.pieceYards} onChange={(e) => onChange({ pieceYards: Math.max(1, Number(e.target.value) || 6) })} aria-label="Yards in a piece" /> yd
              </>
            )}
          </label>
        )}
      </div>
      <p className="qfab-note">
        Laid {layout.options.fold === 'folded' ? 'folded' : 'open'}: {lenText(layout.lengthMm, unit)} of cloth, {Math.round(layout.efficiency * 100)}% of it used.{' '}
        {c.per !== 'piece' && buy.yards > 6 ? `More than one 6-yard piece. ` : buy.yards <= 6 ? `Fits in one 6-yard piece. ` : ''}
        <span className="qcompare">
          {compare.map((x) => (
            <span key={x.w} className={x.w === c.widthMm ? 'on' : ''}>
              {Math.round(x.w / 25.4)}": {x.yd} yd
            </span>
          ))}
        </span>
      </p>
      {layout.warnings.map((w) => (
        <p className="warn" key={w}>
          {w}
        </p>
      ))}
    </div>
  );
}

/** The cloth seen from above, its length running left to right, the pieces where the layout put them. */
function LayoutPicture({ layout, unit, title }: { layout: FabricLayout; unit: Unit; title: string }) {
  const L = Math.max(layout.lengthMm, 100);
  const W = layout.laidWidthMm;
  const pad = 40;
  const padY = Math.max(40, L / 40);
  const font = Math.max(30, L / 55);
  const folded = layout.options.fold === 'folded';
  return (
    <figure className="qlayout" data-testid="quote-layout">
      <svg viewBox={`${-pad} ${-padY} ${L + 2 * pad} ${W + 2 * padY}`} role="img" aria-label={`Layout of ${title}`}>
        <rect x={0} y={0} width={L} height={W} className="cloth" />
        {Array.from({ length: Math.floor(L / 914.4) }, (_, i) => (
          <g key={i}>
            <line x1={(i + 1) * 914.4} y1={-12} x2={(i + 1) * 914.4} y2={W} className="yard" />
            <text x={(i + 1) * 914.4} y={-10} className="yardtx" fontSize={font * 0.8}>
              {i + 1} yd
            </text>
          </g>
        ))}
        {layout.placed.map((p, i) => {
          const d = p.loop.map((q, j) => `${j ? 'L' : 'M'}${q.y.toFixed(0)} ${q.x.toFixed(0)}`).join(' ') + ' Z';
          const cx = p.loop.reduce((s, q) => s + q.y, 0) / p.loop.length;
          const cy = p.loop.reduce((s, q) => s + q.x, 0) / p.loop.length;
          return (
            <g key={i}>
              <path d={d} className={`pc ${p.join ? 'join' : ''} ${p.crossGrain ? 'cross' : ''}`} />
              <text x={cx} y={cy} className="pctx" fontSize={font}>
                {p.name.replace(/ \(.*\)$/, '')}
                {p.onFold ? ' (fold)' : p.cuts > 1 ? ' ×2' : ''}
              </text>
            </g>
          );
        })}
        <text x={0} y={folded ? -10 : W + font} className="edge" fontSize={font * 0.8}>
          {folded ? 'FOLD' : 'selvedge'}
        </text>
        <text x={0} y={folded ? W + font : -10} className="edge" fontSize={font * 0.8}>
          {folded ? 'selvedges' : 'selvedge'}
        </text>
      </svg>
      <figcaption>
        {title}: {lenText(layout.lengthMm, unit)} at {widthLabel(layout.options.widthMm)}
        {folded ? ', folded in half' : ''}. Grain runs left to right.
      </figcaption>
    </figure>
  );
}

export type { FabricGroup };
