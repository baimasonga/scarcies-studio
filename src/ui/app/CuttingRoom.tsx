// The cutting room: make a marker for one cloth (every size in the ratio
// laid as tightly as it goes), set the spread (width, open or folded, layers),
// and print the marker at 1:1, the cutting order and the bundle tickets.
// The marker itself is made in core/marker.ts.

import { useEffect, useMemo, useState } from 'react';
import { Project, wornGarments } from '../../core/project';
import { FabricGroup, fabricGroups } from '../../core/quote';
import { COMMON_WIDTHS_MM, LayoutFold } from '../../core/fabricLayout';
import { Marker, MarkerSize, makeMarker } from '../../core/marker';
import { SIZE_IDS, SizeChart, SizeId, bestChart, gradeProject, nearestSize } from '../../core/grading';
import { Unit, fmt } from '../../core/measurements';
import { sizeInk } from '../../export/marker';
import { Vec2, bounds } from '../../core/geometry';

export interface CutSettings {
  groupKey: string;
  widthMm: number;
  fold: LayoutFold;
  oneWay: boolean;
  plies: number;
  bundlePlies: number;
  /** garments of each size in one layer; "sample" is the client's own pattern */
  ratio: Record<string, number>;
}

export interface CutJob {
  marker: Marker;
  group: FabricGroup;
  settings: CutSettings;
}

interface Props {
  project: Project;
  charts: SizeChart[];
  onPrint(kind: 'marker' | 'marker-svg' | 'order' | 'tickets' | 'all', job: CutJob): void;
  busy: string | null;
  onClose(): void;
}

const WIDTH_NAMES: Record<number, string> = { 914: '36" (91 cm)', 1143: '45" (114 cm)', 1524: '60" (152 cm)' };
export const SAMPLE = 'sample';

/** The patterns to lay: the client's own pattern, or graded sizes, only the pieces cut from this cloth. */
export function markerSizes(project: Project, group: FabricGroup, ratio: Record<string, number>, chart: SizeChart): MarkerSize[] {
  const index = Number(group.key.split('|')[0]);
  const prefix = wornGarments(project).find((g) => g.index === index)?.prefix ?? '';
  const only = (pattern: MarkerSize['pattern']) => ({ ...pattern, pieces: pattern.pieces.filter((pc) => group.pieces.includes(pc.id.split('#')[0])) });
  const out: MarkerSize[] = [];
  if ((ratio[SAMPLE] ?? 0) > 0) out.push({ size: project.client.name || 'Sample', pattern: group.pattern, ratio: ratio[SAMPLE] });
  const sizes = SIZE_IDS.filter((s) => (ratio[s] ?? 0) > 0);
  if (sizes.length) {
    const m = project.client.measurements;
    const graded = gradeProject(project, { chart, sizes, base: nearestSize(m, chart), from: 'client' });
    for (const g of graded) {
      const garment = g.garments.find((x) => x.prefix === prefix);
      if (garment) out.push({ size: g.size, pattern: only(garment.pattern), ratio: ratio[g.size] });
    }
  }
  return out;
}

const path = (pts: Vec2[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.y.toFixed(1)},${p.x.toFixed(1)}`).join(' ') + 'Z';

function MarkerPicture({ m, unit }: { m: Marker; unit: Unit }) {
  const ink = sizeInk(Object.keys(m.garments));
  const W = m.laidWidthMm;
  const L = Math.max(m.lengthMm, 300);
  // a long marker is shown in rows (a run of sizes can be many metres)
  const seg = L <= 4000 ? L : Math.max(3000, Math.ceil(Math.sqrt((L * W) / 0.45) / 500) * 500);
  const rows = Math.ceil(L / seg);
  const gap = 90;
  const pad = 40;
  const yardMm = 914.4;
  const H = rows * (W + gap);
  return (
    <svg className="cut-marker" viewBox={`${-pad} ${-pad} ${seg + 2 * pad} ${H + pad}`} preserveAspectRatio="xMidYMin meet" data-testid="cut-marker">
      <defs>
        {Array.from({ length: rows }, (_, r) => (
          <clipPath key={r} id={`cutrow${r}`}>
            <rect x={r * seg - 2} y={-30} width={seg + 4} height={W + 60} />
          </clipPath>
        ))}
      </defs>
      {Array.from({ length: rows }, (_, r) => (
        <g key={r} transform={`translate(${-r * seg} ${r * (W + gap)})`} clipPath={`url(#cutrow${r})`}>
          <rect x={0} y={0} width={m.lengthMm} height={W} className="cloth" />
          {Array.from({ length: Math.floor(m.lengthMm / yardMm) }, (_, i) => (
            <g key={i}>
              <line x1={(i + 1) * yardMm} y1={-12} x2={(i + 1) * yardMm} y2={W + 12} className="yard" />
              <text x={(i + 1) * yardMm} y={W + 40} className="tick" textAnchor="middle" fontSize={seg / 70}>
                {i + 1} yd
              </text>
            </g>
          ))}
          {m.options.fold === 'folded' && <line x1={0} y1={0} x2={m.lengthMm} y2={0} className="fold" />}
          {m.placed.map((p, i) => {
            const b = bounds(p.loop);
            const cx = (b.minY + b.maxY) / 2;
            const cy = (b.minX + b.maxX) / 2;
            const fs = Math.max(22, Math.min(70, Math.min(b.maxY - b.minY, b.maxX - b.minX) / 3.2));
            return (
              <g key={i}>
                <path d={path(p.loop)} fill={ink[p.size] + '22'} stroke={ink[p.size]} strokeWidth={4} vectorEffect="non-scaling-stroke">
                  <title>{`${p.label}${p.flipped ? ' (other side)' : ''}${p.turned ? ', turned end for end' : ''}${p.crossGrain ? ', across the grain' : ''}${p.onFold ? ', on the fold' : ''}`}</title>
                </path>
                <text x={cx} y={cy} fontSize={fs} textAnchor="middle" dominantBaseline="middle" fill={ink[p.size]} fontWeight={700}>
                  {p.size.length > 4 ? p.size.slice(0, 1) : p.size}
                </text>
              </g>
            );
          })}
          <text x={r * seg} y={-14} className="edge" fontSize={seg / 70}>
            {r === 0 ? (m.options.fold === 'folded' ? 'fold' : 'selvedge') : `from ${fmt(r * seg, unit)}`}
          </text>
        </g>
      ))}
      <text x={0} y={H - gap + 40 + seg / 50} className="tick" fontSize={seg / 60}>
        {fmt(m.lengthMm, unit)} long{rows > 1 ? `, shown in ${rows} rows` : ''}
      </text>
    </svg>
  );
}

export function CuttingRoom({ project, charts, onPrint, busy, onClose }: Props) {
  const unit = project.client.unit;
  const groups = useMemo(() => fabricGroups(project), [project]);
  const chart = useMemo(() => bestChart(project.client.measurements, charts), [project.client.measurements, charts]);
  const [s, setS] = useState<CutSettings>(() => ({
    groupKey: groups[0]?.key ?? '',
    widthMm: groups[0]?.defaultWidthMm ?? 1143,
    fold: 'open',
    oneWay: false,
    plies: 1,
    bundlePlies: 10,
    ratio: { [SAMPLE]: 1 },
  }));
  const group = groups.find((g) => g.key === s.groupKey) ?? groups[0];
  const [marker, setMarker] = useState<Marker | null>(null);
  const [working, setWorking] = useState(false);
  const set = (p: Partial<CutSettings>) => setS({ ...s, ...p });
  const setRatio = (k: string, n: number) => set({ ratio: { ...s.ratio, [k]: Math.max(0, Math.min(9, n)) } });

  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose]);

  // lay the marker a moment after a change, so the window stays quick while settings are clicked through
  useEffect(() => {
    if (!group) return;
    setWorking(true);
    const t = setTimeout(() => {
      const sizes = markerSizes(project, group, s.ratio, chart);
      setMarker(sizes.length ? makeMarker(sizes, { widthMm: s.widthMm, fold: s.fold, oneWay: s.oneWay, plies: s.plies, bundlePlies: s.bundlePlies }) : null);
      setWorking(false);
    }, 60);
    return () => clearTimeout(t);
  }, [project, group, s, chart]);

  const job: CutJob | null = marker && group ? { marker, group, settings: s } : null;
  const ink = marker ? sizeInk(Object.keys(marker.garments)) : {};
  const base = nearestSize(project.client.measurements, chart);
  const totalGarments = marker ? Object.values(marker.garments).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib cutroom" role="dialog" aria-label="Cutting room" data-testid="cut-room">
        <div className="lib-head">
          <h2>Cutting room</h2>
          <span className="sub">{project.name} · marker, spread and bundle tickets</span>
          <span className="spacer" />
          <button className="x" onClick={onClose} aria-label="Close the cutting room">
            ×
          </button>
        </div>
        <div className="cut-body">
          <aside className="grade-side">
            {groups.length > 1 && (
              <label className="grade-field">
                Cloth
                <select
                  value={group?.key}
                  onChange={(e) => set({ groupKey: e.target.value, widthMm: groups.find((g) => g.key === e.target.value)?.defaultWidthMm ?? s.widthMm })}
                  data-testid="cut-cloth"
                >
                  {groups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.name} ({g.garment.toLowerCase()})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="grade-field">
              Cloth width
              <select
                value={COMMON_WIDTHS_MM.includes(s.widthMm) ? s.widthMm : 'other'}
                onChange={(e) => e.target.value !== 'other' && set({ widthMm: Number(e.target.value) })}
                data-testid="cut-width"
              >
                {COMMON_WIDTHS_MM.map((w) => (
                  <option key={w} value={w}>
                    {WIDTH_NAMES[w]}
                  </option>
                ))}
                {!COMMON_WIDTHS_MM.includes(s.widthMm) && <option value="other">{fmt(s.widthMm, unit)}</option>}
              </select>
            </label>
            <fieldset className="grade-field">
              <legend>Spread</legend>
              <label>
                <input type="radio" checked={s.fold === 'open'} onChange={() => set({ fold: 'open' })} /> Open, each layer face up
              </label>
              <label>
                <input type="radio" checked={s.fold === 'folded'} onChange={() => set({ fold: 'folded' })} data-testid="cut-folded" /> Folded, selvedges together
              </label>
              <label>
                <input type="checkbox" checked={s.oneWay} onChange={(e) => set({ oneWay: e.target.checked })} /> One-way print (no turning)
              </label>
              <label>
                Layers
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={s.plies}
                  onChange={(e) => set({ plies: Math.max(1, Math.min(200, Number(e.target.value) || 1)) })}
                  className="qnum"
                  data-testid="cut-plies"
                />
              </label>
              <label>
                Bundle every
                <input type="number" min={1} max={50} value={s.bundlePlies} onChange={(e) => set({ bundlePlies: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} className="qnum" />
                layers
              </label>
            </fieldset>
            <div className="grade-field">
              Sizes in the marker
              <small>How many of each size one layer cuts.</small>
              <div className="cut-ratio">
                <span className="cut-ratio-row">
                  <span>{project.client.name}'s own pattern</span>
                  <Stepper value={s.ratio[SAMPLE] ?? 0} onChange={(n) => setRatio(SAMPLE, n)} label="sample" />
                </span>
                {SIZE_IDS.map((z: SizeId) => (
                  <span key={z} className="cut-ratio-row">
                    <span>
                      {chart.name} {z}
                      {z === base ? ' (nearest)' : ''}
                    </span>
                    <Stepper value={s.ratio[z] ?? 0} onChange={(n) => setRatio(z, n)} label={z} />
                  </span>
                ))}
              </div>
            </div>
          </aside>
          <section className="cut-main">
            <div className="cut-stats" data-testid="cut-stats">
              {marker ? (
                <>
                  <span>
                    Marker <b data-testid="cut-length">{fmt(marker.lengthMm, unit)}</b>
                  </span>
                  <span>
                    Cloth used <b data-testid="cut-efficiency">{Math.round(marker.efficiency * 100)}%</b>
                  </span>
                  <span>
                    {marker.options.plies} layer{marker.options.plies > 1 ? 's' : ''}:{' '}
                    <b>
                      {totalGarments} garment{totalGarments === 1 ? '' : 's'}
                    </b>
                  </span>
                  <span>
                    Spread <b>{(marker.spreadMm / 1000).toFixed(2)} m</b> (buy {marker.buy.yards} yd)
                  </span>
                  {Object.keys(marker.garments).map((z) => (
                    <span key={z} style={{ color: ink[z] }}>
                      ■ {z} × {marker.garments[z]}
                    </span>
                  ))}
                </>
              ) : (
                <span>{groups.length ? 'Choose at least one size.' : 'This project has no pieces yet.'}</span>
              )}
              {working && <span className="sub">Laying the marker…</span>}
            </div>
            {marker && <MarkerPicture m={marker} unit={unit} />}
            {marker?.warnings.map((w) => (
              <p key={w} className="cut-warn">
                {w}
              </p>
            ))}
          </section>
          <section className="grade-right">
            <h3>Bundles</h3>
            {marker && (
              <table className="grade-table" data-testid="cut-bundles">
                <thead>
                  <tr>
                    <th>No.</th>
                    <th>Size</th>
                    <th>Piece</th>
                    <th>Qty</th>
                    <th>Layers</th>
                  </tr>
                </thead>
                <tbody>
                  {marker.bundles.slice(0, 60).map((b) => (
                    <tr key={b.no}>
                      <td>{b.no}</td>
                      <td style={{ color: ink[b.size] }}>{b.size}</td>
                      <td>{b.piece}</td>
                      <td>{b.qty}</td>
                      <td>
                        {b.plies[0]}–{b.plies[1]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {marker && marker.bundles.length > 60 && <p className="sub">and {marker.bundles.length - 60} more on the tickets.</p>}
            <h3>Print</h3>
            <div className="grade-print">
              <button disabled={!!busy || !job} onClick={() => job && onPrint('all', job)} data-testid="cut-print-all">
                Cutting order + tickets (A4)
              </button>
              <button disabled={!!busy || !job} onClick={() => job && onPrint('marker', job)} data-testid="cut-print-marker">
                Marker, 1:1 PDF
              </button>
              <button disabled={!!busy || !job} onClick={() => job && onPrint('marker-svg', job)}>
                Marker SVG
              </button>
            </div>
            <p className="sub">
              The marker is printed the cloth's width at full size, for a plotter or a copy shop roll. Lay it on the top layer and cut through. Each bundle's ticket stays with its pieces through
              sewing, so a garment is sewn from one layer of cloth.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Stepper({ value, onChange, label }: { value: number; onChange(n: number): void; label: string }) {
  return (
    <span className="stepper">
      <button onClick={() => onChange(value - 1)} disabled={value <= 0} aria-label={`Fewer ${label}`}>
        −
      </button>
      <b data-testid={`cut-ratio-${label}`}>{value}</b>
      <button onClick={() => onChange(value + 1)} disabled={value >= 9} aria-label={`More ${label}`} data-testid={`cut-more-${label}`}>
        +
      </button>
    </span>
  );
}
