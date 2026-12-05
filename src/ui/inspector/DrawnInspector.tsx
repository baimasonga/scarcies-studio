// Properties of a piece the tailor drew: its name and cutting, where it goes on
// the body for the fitting mirror, each of its lines (raw edge, hem, neckline,
// or the seam it is sewn to), and the copies a pattern usually needs.
import type { InspectorCtx } from './context';
import { NumField } from '../fields';
import {
  DrawnPattern,
  DrawnPiece,
  LINE_KINDS,
  ZONES,
  DEFAULT_ALLOWANCE,
  copyPiece,
  emptyDrawn,
  flipPiece,
  lineName,
  outline,
  pieceLines,
  unfoldPiece,
  DrawnZone,
  removeDrawnPiece,
  flipInPattern,
} from '../../core/drawn';
import { bounds, polylineLength } from '../../core/geometry';
import { bodyDepths } from '../../core/garment';
import { SEAM_COLOURS } from '../DrawTools';
import { EDGE_NAMES } from '../../core/tools';

export function drawnInspector(ctx: InspectorCtx, id: string) {
  const { project, update, f, unit, setSelection, diagnostics, pattern } = ctx;
  const d = project.drawn ?? emptyDrawn();
  const pc = d.pieces.find((x) => x.id === id);
  if (!pc) return null;
  const edit = (fn: (x: DrawnPiece) => DrawnPiece, label: string, key?: string) =>
    update((p) => ({ ...p, drawn: { ...(p.drawn ?? emptyDrawn()), pieces: (p.drawn?.pieces ?? []).map((x) => (x.id === id ? fn(x) : x)) } }), label, key);
  const editAll = (fn: (dd: DrawnPattern) => DrawnPattern, label: string) => update((p) => ({ ...p, drawn: fn(p.drawn ?? emptyDrawn()) }), label);
  const b = bounds(outline(pc).pts);
  const lines = pieceLines(pc);
  const depths = bodyDepths(project.client.measurements);
  const onBody = pc.zone !== 'flat';
  const sideways = pc.zone === 'front' || pc.zone === 'back';
  const top = b.minY + pc.dy;
  const across = (b.minX + b.maxX) / 2 + pc.dx;
  const setTop = (mm: number, label: string) => edit((x) => ({ ...x, dy: Math.round(mm - b.minY) }), label);
  // seams this piece is in, numbered as on the mat
  const sewnAll = pattern.seams.filter((s) => d.seams.some((x) => x.id === s.id));
  const mine = sewnAll.map((s, k) => ({ s, k })).filter(({ s }) => s.a.piece === id || s.b.piece === id);
  const partnerOf = (lineId: string) => mine.find(({ s }) => (s.a.piece === id && s.a.edge === lineId) || (s.b.piece === id && s.b.edge === lineId));
  const copy = (zone: DrawnZone | null, flip: boolean, label: string) => {
    const w = b.maxX - b.minX;
    let c = copyPiece(pc, { x: w + 120, y: 0 }, label);
    if (flip) c = flipPiece(c);
    if (zone) c = { ...c, zone, dx: pc.dx - (w + 120), dy: pc.dy };
    else c = { ...c, dx: pc.dx - (w + 120) };
    update((p) => ({ ...p, drawn: { ...(p.drawn ?? emptyDrawn()), pieces: [...(p.drawn?.pieces ?? []), c] } }), `Copied ${pc.name} as ${c.name}`);
    setSelection({ kind: 'piece', id: c.id });
  };
  return (
    <div className="drawn-inspector" data-testid="drawn-inspector">
      <h2>{pc.name}</h2>
      <p className="sub">
        A piece you drew. {f(b.maxX - b.minX)} × {f(b.maxY - b.minY)} on the sewing line, {lines.length} line{lines.length > 1 ? 's' : ''}. Reshape it with Draw Piece (B) or Direct Select (A); cut it with Scissors (X); sew it with Sew (N).
      </p>
      <label className="field">
        <span className="field-label">Name</span>
        <input value={pc.name} onChange={(e) => edit((x) => ({ ...x, name: e.target.value }), 'Renamed a piece', `dname-${id}`)} data-testid="drawn-name" />
      </label>
      <div className="row">
        <NumField label="Cut" mm={pc.cut} unit={unit} raw="×" min={1} max={20} step={1} onChange={(n) => edit((x) => ({ ...x, cut: Math.max(1, Math.round(n)) }), `Cut ${pc.name} ×${n}`)} />
        <label className="check" title="Cut with the fabric folded face to face, so you get a left and a right">
          <input type="checkbox" checked={pc.pair} onChange={(e) => edit((x) => ({ ...x, pair: e.target.checked, cut: e.target.checked ? Math.max(2, x.cut) : x.cut }), e.target.checked ? 'Cut as a pair' : 'Cut singly')} /> Mirrored pair
        </label>
      </div>
      <label className="field">
        <span className="field-label">Grainline</span>
        <select value={pc.grainDeg} onChange={(e) => edit((x) => ({ ...x, grainDeg: Number(e.target.value) }), 'Turned the grainline')}>
          <option value={0}>Straight down the piece</option>
          <option value={90}>Across the piece</option>
          <option value={45}>On the bias (45°)</option>
          <option value={-45}>On the bias (−45°)</option>
        </select>
      </label>

      <h3>On the body</h3>
      <label className="field">
        <span className="field-label">Goes</span>
        <select
          value={pc.zone}
          onChange={(e) => {
            const zone = e.target.value as DrawnZone;
            edit((x) => ({ ...x, zone }), `${pc.name}: ${ZONES.find((z) => z.id === zone)!.name.toLowerCase()}`);
          }}
          data-testid="drawn-zone"
        >
          {ZONES.map((z) => (
            <option key={z.id} value={z.id} title={z.note}>
              {z.name}
            </option>
          ))}
        </select>
      </label>
      <p className="sub">{ZONES.find((z) => z.id === pc.zone)!.note}.</p>
      {onBody && (
        <>
          <NumField
            label={pc.zone === 'armR' || pc.zone === 'armL' ? 'Top: down the arm from the shoulder' : 'Top: down from the shoulder (neck point)'}
            mm={Math.round(top)}
            unit={unit}
            signed
            min={-400}
            max={2000}
            onChange={(mm) => setTop(mm, `${pc.name} top at ${f(mm)}`)}
            testId="drawn-top"
          />
          {pc.zone !== 'armR' && pc.zone !== 'armL' && (
            <div className="row chips">
              <button onClick={() => setTop(0, `${pc.name} top at the shoulder`)}>Top at shoulder</button>
              <button onClick={() => setTop(depths.waist, `${pc.name} top at the waist`)} data-testid="drawn-top-waist">
                at waist
              </button>
              <button onClick={() => setTop(depths.hip, `${pc.name} top at the hip`)}>at hip</button>
            </div>
          )}
          {sideways && (
            <NumField
              label="Across: middle of the piece from the centre line (+ is the body's left)"
              mm={Math.round(across)}
              unit={unit}
              signed
              min={-800}
              max={800}
              onChange={(mm) => edit((x) => ({ ...x, dx: Math.round(mm - (b.minX + b.maxX) / 2) }), `${pc.name} moved across ${f(mm)}`)}
            />
          )}
        </>
      )}

      <h3>Lines</h3>
      <ul className="drawn-lines">
        {lines.map((ln, k) => {
          const sewn = partnerOf(ln.id);
          const info = pc.lines[ln.id] ?? {};
          const kind = info.kind ?? 'open';
          const other = sewn ? (sewn.s.a.piece === id && sewn.s.a.edge === ln.id ? sewn.s.b : sewn.s.a) : null;
          const otherName = other ? nameOfSide(ctx, other) : '';
          return (
            <li key={ln.id} data-testid={`drawn-line-${k + 1}`}>
              <div className="row">
                <b>{lineName(pc, ln.id)}</b>
                <span className="sub">{f(polylineLength(ln.points))}</span>
                {ln.points.length === 2 && !sewn && (
                  <button
                    className="link"
                    title="This piece was drawn on the fold: mirror it about this straight line to make the whole piece"
                    onClick={() => {
                      const u = unfoldPiece(pc, ln.id);
                      if (u) edit(() => u, `Unfolded ${pc.name}`);
                    }}
                  >
                    Unfold here
                  </button>
                )}
              </div>
              {sewn ? (
                <p className="sub">
                  <span className="seam-no" style={{ background: SEAM_COLOURS[sewn.k % SEAM_COLOURS.length] }}>
                    {sewn.k + 1}
                  </span>{' '}
                  Sewn to {otherName}.{' '}
                  {(() => {
                    const c = diagnostics.seams.find((x) => x.seamId === sewn.s.id);
                    return c ? <span className={c.ok ? '' : 'bad'}>{c.ok ? 'Lengths match.' : `Differs by ${f(c.difference)}.`}</span> : null;
                  })()}{' '}
                  <button className="link" onClick={() => editAll((dd) => ({ ...dd, seams: dd.seams.map((x) => (x.id === sewn.s.id ? { ...x, reversed: !x.reversed } : x)) }), 'Flipped a seam')} title="Sew it the other way round, if the drape shows it twisted">
                    Flip
                  </button>{' '}
                  <button className="link" onClick={() => editAll((dd) => ({ ...dd, seams: dd.seams.filter((x) => x.id !== sewn.s.id) }), 'Unpicked a seam')} data-testid={`unpick-${k + 1}`}>
                    Unpick
                  </button>
                </p>
              ) : (
                <div className="row">
                  <select value={kind} onChange={(e) => edit((x) => ({ ...x, lines: { ...x.lines, [ln.id]: { ...info, kind: e.target.value as typeof kind, allowance: undefined } } }), `${lineName(pc, ln.id)}: ${e.target.value}`)} aria-label={`${lineName(pc, ln.id)} is`}>
                    {LINE_KINDS.filter((x) => x.id !== 'seam').map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                  <NumField label="Allowance" mm={info.allowance ?? DEFAULT_ALLOWANCE[kind]} unit={unit} min={0} max={80} onChange={(mm) => edit((x) => ({ ...x, lines: { ...x.lines, [ln.id]: { ...info, allowance: mm } } }), `${lineName(pc, ln.id)} allowance ${f(mm)}`)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sub">Sew a line with Sew (N): click it, then the line it joins.</p>

      <h3>Copies</h3>
      <div className="row wrap">
        <button onClick={() => copy('back', false, `${pc.name.replace(/front/i, '').trim() || pc.name} back`)} data-testid="drawn-copy-back">
          Copy for the back
        </button>
        <button onClick={() => copy(pc.zone === 'armR' ? 'armL' : pc.zone === 'armL' ? 'armR' : null, true, `${pc.name} (other side)`)} data-testid="drawn-copy-mirror">
          Mirrored copy
        </button>
        <button onClick={() => copy(null, false, `${pc.name} copy`)}>Duplicate</button>
        <button onClick={() => editAll((dd) => flipInPattern(dd, id), `Flipped ${pc.name}`)}>Flip</button>
        <button
          className="danger"
          onClick={() => {
            editAll((dd) => removeDrawnPiece(dd, id), `Deleted ${pc.name}`);
            setSelection({ kind: 'block' });
          }}
          data-testid="drawn-delete"
        >
          Delete piece
        </button>
      </div>
    </div>
  );
}

function nameOfSide(ctx: InspectorCtx, sd: { piece: string; edge: string }): string {
  const dp = ctx.project.drawn?.pieces.find((x) => x.id === sd.piece);
  if (dp) return `${dp.name}, ${lineName(dp, sd.edge).toLowerCase()}`;
  const pc = ctx.pattern.pieces.find((x) => x.id === sd.piece);
  const e = pc?.edges.find((x) => x.id === sd.edge);
  return `${pc?.name ?? sd.piece}, ${(e?.label ?? EDGE_NAMES[sd.edge] ?? sd.edge).toLowerCase()}`;
}
