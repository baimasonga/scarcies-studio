// The garment parts library: build a garment by snapping on parts (body,
// neckline, collar, opening, sleeves, cuffs, skirt or wrapper, hem, yoke,
// embroidery panel, pockets), or start from an outfit made of them. Every
// card is drawn on the garment being designed, so it shows what that part
// would look like on it before it is snapped on.

import { useMemo, useState } from 'react';
import { Pattern } from '../core/pattern';
import { GarmentParams } from '../core/garment';
import { GARMENT_PARTS, OUTFITS, Outfit, GarmentPart, PART_CATEGORIES, PartCategory, outfitDesign, usesPart, withPart, partInUse } from '../core/partsLibrary';
import { DEFAULT_PARTS } from '../core/parts';
import { FlatSketch } from './FlatSketch';

export interface PartsPanelProps {
  /** the garment being designed is a garment from parts */
  isParts: boolean;
  garmentName: string;
  clientName: string;
  /** the block of the garment (its parts) */
  design: GarmentParams;
  pattern: Pattern;
  /** the pattern a design would draft, on this client, with the current alterations */
  draft(params: GarmentParams): Pattern;
  /** can add garments worn with this one (only on the outer garment) */
  canWearWith: boolean;
  initialTab?: 'build' | 'outfits';
  onSnap(part: GarmentPart): void;
  onOutfit(o: Outfit, mode: 'apply' | 'new'): void;
  onClose(): void;
}

const WHO = { all: 'Everyone', men: 'Men', women: 'Women' } as const;

export function PartsPanel(p: PartsPanelProps) {
  const [tab, setTab] = useState<'build' | 'outfits'>(p.initialTab ?? 'build');
  const [cat, setCat] = useState<PartCategory | 'all'>('all');
  const [who, setWho] = useState<'all' | 'men' | 'women'>('all');
  const [selPart, setSelPart] = useState<GarmentPart | null>(null);
  const [selOutfit, setSelOutfit] = useState<Outfit | null>(OUTFITS[0]);
  const base = p.isParts ? p.design : DEFAULT_PARTS;
  const key = JSON.stringify(base);
  // a preview of every part on this garment
  const previews = useMemo(() => {
    const out = new Map<string, Pattern>();
    for (const x of GARMENT_PARTS) {
      try {
        out.set(x.id, p.draft(withPart(base, x)));
      } catch {
        /* a preview that cannot be drafted is left blank */
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, p.draft]);
  const outfitPreviews = useMemo(() => new Map(OUTFITS.map((o) => [o.id, p.draft(outfitDesign(DEFAULT_PARTS, o))])), [p.draft]);
  const chosen = useMemo(() => {
    const out: { cat: PartCategory; name: string }[] = [];
    if (!p.isParts) return out;
    for (const c of PART_CATEGORIES) {
      const hit = partInUse(p.design, c.id);
      if (hit) out.push({ cat: c.id, name: hit.name });
    }
    return out;
  }, [p.isParts, p.design]);

  const cats = cat === 'all' ? PART_CATEGORIES : PART_CATEGORIES.filter((c) => c.id === cat);
  const outfits = OUTFITS.filter((o) => who === 'all' || o.who === who || o.who === 'all');

  const partCard = (x: GarmentPart) => {
    const on = p.isParts && usesPart(p.design, x);
    const pat = previews.get(x.id);
    return (
      <button
        key={x.id}
        className={`lib-card part-card ${on ? 'on' : ''}`}
        onClick={() => (setSelPart(x), p.onSnap(x))}
        title={x.note}
        data-testid={`part-${x.id}`}
        aria-pressed={on}
      >
        <span className="sketch-box">{pat && <FlatSketch pattern={pat} highlight={x.category} size={92} label={x.name} />}</span>
        <b>{x.name}</b>
        <small>{x.seenIn.slice(0, 2).join(', ') || ' '}</small>
      </button>
    );
  };

  return (
    <div className="lib-overlay" role="dialog" aria-label="Garment parts" data-testid="parts" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="lib parts">
        <header className="lib-head">
          <h2>Garment parts</h2>
          <nav className="tabs lib-tabs">
            <button className={tab === 'build' ? 'on' : ''} onClick={() => setTab('build')} data-testid="parts-tab-build">
              Build from parts
            </button>
            <button className={tab === 'outfits' ? 'on' : ''} onClick={() => setTab('outfits')} data-testid="parts-tab-outfits">
              Outfits <small>{OUTFITS.length}</small>
            </button>
          </nav>
          {tab === 'build' ? (
            <select value={cat} onChange={(e) => setCat(e.target.value as PartCategory | 'all')} aria-label="Kind of part">
              <option value="all">Every kind of part</option>
              {PART_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="seg" role="group" aria-label="Who wears it">
              {(Object.keys(WHO) as (keyof typeof WHO)[]).map((w) => (
                <button key={w} className={who === w ? 'on' : ''} onClick={() => setWho(w)}>
                  {WHO[w]}
                </button>
              ))}
            </div>
          )}
          <span className="spacer" />
          <button className="x" onClick={p.onClose} aria-label="Close parts">
            ×
          </button>
        </header>
        <div className="lib-body">
          <div className="parts-main">
            {!p.isParts && (
              <p className="notice-inline" data-testid="parts-convert-note">
                The {p.garmentName.toLowerCase()} is a fixed block. Snapping on a part turns it into a garment from parts, keeping its lengths and ease (one step: Undo goes back).
              </p>
            )}
            {tab === 'build'
              ? cats.map((c) => (
                  <section key={c.id} className="parts-cat" data-testid={`parts-cat-${c.id}`}>
                    <h3>
                      {c.name} <small>{c.hint}</small>
                    </h3>
                    <div className="parts-row">{GARMENT_PARTS.filter((x) => x.category === c.id).map(partCard)}</div>
                  </section>
                ))
              : (
                  <div className="lib-grid outfits">
                    {outfits.map((o) => (
                      <button key={o.id} className={`lib-card part-card ${selOutfit?.id === o.id ? 'on' : ''}`} onClick={() => setSelOutfit(o)} onDoubleClick={() => p.onOutfit(o, 'apply')} data-testid={`outfit-${o.id}`} title={o.note}>
                        <span className="sketch-box big">{outfitPreviews.get(o.id) && <FlatSketch pattern={outfitPreviews.get(o.id)!} size={120} label={o.name} />}</span>
                        <b>{o.name}</b>
                        <small>
                          {WHO[o.who]} · {o.region}
                        </small>
                      </button>
                    ))}
                  </div>
                )}
          </div>
          <aside className="lib-detail parts-detail">
            {tab === 'build' ? (
              <>
                <h3>{p.isParts ? 'Your garment' : `The ${p.garmentName.toLowerCase()}`}</h3>
                <div className="sketch-big">
                  <FlatSketch pattern={p.pattern} size={250} label="Your garment" />
                </div>
                {chosen.length > 0 && (
                  <dl className="lib-facts">
                    {chosen.map((x) => (
                      <div key={x.cat} className="fact">
                        <dt>{PART_CATEGORIES.find((c) => c.id === x.cat)!.name}</dt>
                        <dd>{x.name}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {selPart ? (
                  <div className="part-note" data-testid="part-note">
                    <b>{selPart.name}</b>
                    <p>{selPart.note}</p>
                    {selPart.seenIn.length > 0 && <p className="sub">Seen in: {selPart.seenIn.join(', ')}</p>}
                  </div>
                ) : (
                  <p className="sub">Click a part to snap it on. Each card shows the part on your garment. Every line stays editable afterwards with Reshape, Direct Select, Seam Pen and Dart.</p>
                )}
              </>
            ) : selOutfit ? (
              <>
                <h3>{selOutfit.name}</h3>
                <div className="sketch-big">{outfitPreviews.get(selOutfit.id) && <FlatSketch pattern={outfitPreviews.get(selOutfit.id)!} size={250} label={selOutfit.name} />}</div>
                <p>{selOutfit.note}</p>
                <dl className="lib-facts">
                  <dt>Worn by</dt>
                  <dd>{WHO[selOutfit.who]}</dd>
                  <dt>Where</dt>
                  <dd>{selOutfit.region}</dd>
                  <dt>Parts</dt>
                  <dd>{selOutfit.parts.map((id) => GARMENT_PARTS.find((x) => x.id === id)?.name).filter(Boolean).join(', ')}</dd>
                  {selOutfit.wearWith?.length ? (
                    <>
                      <dt>Worn with</dt>
                      <dd>{selOutfit.wearWith.map((t) => (t === 'sokoto' ? 'Sokoto trousers' : t)).join(', ')} (added to the ensemble)</dd>
                    </>
                  ) : null}
                  {selOutfit.accessories && (
                    <>
                      <dt>Also worn</dt>
                      <dd>{selOutfit.accessories} (not drafted)</dd>
                    </>
                  )}
                </dl>
                <div className="row">
                  <button className="primary" onClick={() => p.onOutfit(selOutfit, 'apply')} data-testid="outfit-apply">
                    Use on this garment
                  </button>
                  <button onClick={() => p.onOutfit(selOutfit, 'new')} data-testid="outfit-new">
                    New project for {p.clientName}
                  </button>
                </div>
                {!p.canWearWith && selOutfit.wearWith?.length ? <p className="sub">Garments worn with it are added only when the outer garment is open.</p> : null}
              </>
            ) : null}
          </aside>
        </div>
        <footer className="lib-foot">
          <span className="sub">Parts are drafted from the client's measurements, so every combination grades to a new client and its seams match. Head ties (gele) and caps (fila) are drafted too and shown on the head in the fitting mirror; shawls (ipele) are noted with outfits but not drafted.</span>
        </footer>
      </div>
    </div>
  );
}
