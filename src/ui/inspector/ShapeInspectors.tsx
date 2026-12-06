import { DART_LIMITS, dartsOf, findDart, isFishEye, updateDart } from '../../core/darts';
import { bounds, polylineLength, v } from '../../core/geometry';
import { edgeLength, sewingLoop } from '../../core/pattern';
import { edgeAngle, mirrorEdgeId, moveEdge, moveNode, nodeName, seamPartners, setEdgeAngle, setEdgeLength, shapePiece, shapedEdgeLength, toggleSmooth } from '../../core/shape';
import { EDGE_NAMES, basePieceId } from '../../core/tools';
import { PIECE_NAMES, isLeftTwin } from '../app/helpers';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';

const pieceTitle = (base: string) => (PIECE_NAMES[base] ?? base).toLowerCase();
const edgeLabel = (id: string) => EDGE_NAMES[id] ?? id;

export function nodeInspector(ctx: InspectorCtx, base: string, key: string) {
  const { basePattern, deleteSelected, f, nodes, pattern, setSelection, shapeOnce, shapeOpts, unit } = ctx;
  const shownPieceOf = (base: string) => pattern.pieces.find((x) => basePieceId(x.id) === base && !isLeftTwin(x.id))!;
  const n = nodes[base]?.flat().find((x) => x.key === key);
  const pc = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
  if (!n) return <p className="sub">This point was removed.</p>;
  const name = nodeName(pc, key);
  const E = shownPieceOf(base).edges;
  const i = E.findIndex((e) => e.id === n.edgeId);
  const adj = n.kind === 'corner' ? [E[(i - 1 + E.length) % E.length], E[i]] : [E[i]];
  const smooth = !!(n.hin || n.hout);
  return (
    <>
      <h2 style={{ textTransform: 'capitalize' }}>{name}</h2>
      <p className="sub">
        Point on the {pieceTitle(base)}. {shapeOpts.mirror ? 'Mirrored to the other half. ' : ''}
        {shapeOpts.link && seamPartners(basePattern, base).size ? `Seam points move with the matching seam on the ${[...seamPartners(basePattern, base).keys()].map((x) => pieceTitle(x)).join(' and ')} (Alt-drag: this piece only).` : ''}
      </p>
      <NumField key={`x-${base}-${key}`} label="Across from centre line" mm={n.p.x} unit={unit} testId="node-x" onChange={(mm) => shapeOnce(`Moved the ${name}`, (layer) => moveNode(layer, basePattern, base, key, v(mm - n.p.x, 0), shapeOpts))} />
      <NumField key={`y-${base}-${key}`} label="Down from shoulder line" mm={n.p.y} unit={unit} testId="node-y" onChange={(mm) => shapeOnce(`Moved the ${name}`, (layer) => moveNode(layer, basePattern, base, key, v(0, mm - n.p.y), shapeOpts))} />
      <h3>Lines meeting here</h3>
      <ul className="seams">
        {adj.map((e) => (
          <li key={e.id}>
            <a href="#" onClick={(ev) => (ev.preventDefault(), setSelection({ kind: 'edge', piece: base, edge: e.id }))}>
              {edgeLabel(e.id)}
            </a>
            : {f(edgeLength(e))}
          </li>
        ))}
      </ul>
      <div className="row">
        <button onClick={() => shapeOnce(`${name}: made ${smooth ? 'sharp' : 'smooth'}`, (layer) => toggleSmooth(layer, basePattern, base, key, shapeOpts, nodes[base]))} data-testid="toggle-smooth">
          {smooth ? 'Make a sharp corner' : 'Make a smooth curve'}
        </button>
        {n.kind !== 'corner' && <button onClick={deleteSelected}>Delete point</button>}
      </div>
      <p className="sub">Arrow keys nudge this point by 1 mm, Shift + arrow by 10 mm.</p>
    </>
  );
}

export function dartInspector(ctx: InspectorCtx, base: string, id: string) {
  const { basePattern, deleteSelected, editDart, f, pattern, setSelection, shapesAll, unit } = ctx;
  const shownPieceOf = (base: string) => pattern.pieces.find((x) => basePieceId(x.id) === base && !isLeftTwin(x.id))!;
  const d = findDart(shapesAll, base, id);
  if (!d) return <p className="sub">This dart was removed.</p>;
  const pc = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
  const line = shapePiece(pc, shapesAll[base]).edges.find((x) => x.id === d.edgeId);
  const L = line ? polylineLength(line.points) : 1;
  const nm = edgeLabel(d.edgeId).toLowerCase();
  const twin = findDart(shapesAll, base, id.endsWith('m') ? id.slice(0, -1) : `${id}m`);
  const set = (label: string, patch: Parameters<typeof updateDart>[3]) => editDart(base, id, `Dart: ${label}`, (s) => updateDart(s, base, id, patch));
  if (isFishEye(d)) {
    const fe = shownPieceOf(base).fishEyes?.find((x) => x.id === id);
    const b = bounds(sewingLoop(shapePiece(pc, shapesAll[base])));
    const W = b.maxX - b.minX || 1, H = b.maxY - b.minY || 1;
    return (
      <>
        <h2>Fish-eye dart</h2>
        <p className="sub">
          Inside the {pieceTitle(base)}
          {twin ? ', with its mirror on the other half' : ''}. Pointed at both ends and widest at the waist: fold on the centre line and stitch from point to point. It takes in the waist without a seam, and shapes over the bust above and the seat below.
        </p>
        <NumField key={`fw-${id}`} label="Width at the waist (cloth taken in)" mm={d.width} unit={unit} min={DART_LIMITS.width[0]} max={DART_LIMITS.width[1]} testId="fisheye-width" onChange={(mm) => set(`width ${f(mm)}`, { width: mm })} />
        <NumField key={`fu-${id}`} label="Length up to the top point" mm={d.length} unit={unit} min={DART_LIMITS.length[0]} max={DART_LIMITS.length[1]} testId="fisheye-up" onChange={(mm) => set(`up ${f(mm)}`, { length: mm })} />
        <NumField key={`fd-${id}`} label="Length down to the bottom point" mm={d.down ?? d.length} unit={unit} min={DART_LIMITS.length[0]} max={DART_LIMITS.length[1]} testId="fisheye-down" onChange={(mm) => set(`down ${f(mm)}`, { down: mm })} />
        <NumField key={`fx-${id}`} label="Across, from the left of the piece" mm={Math.round((d.u ?? 0.5) * W)} unit={unit} min={0} max={W} testId="fisheye-x" onChange={(mm) => set('moved across', { u: mm / W })} />
        <NumField key={`fy-${id}`} label="Widest line, down from the top of the piece" mm={Math.round((d.v ?? 0.5) * H)} unit={unit} min={0} max={H} testId="fisheye-y" onChange={(mm) => set('moved up or down', { v: mm / H })} />
        {!fe && <p className="sub">Its centre is off the piece, so it is not drawn. Move it back onto the piece.</p>}
        <div className="row">
          <button onClick={deleteSelected} data-testid="dart-delete">
            Delete dart
          </button>
        </div>
        <p className="sub">With the Dart tool (D), drag the dart to move it, or click inside a piece to add another.</p>
      </>
    );
  }
  const shown = shownPieceOf(base).edges.find((x) => x.id === d.edgeId);
  return (
    <>
      <h2>Dart</h2>
      <p className="sub">
        On the {nm} of the {pieceTitle(base)}
        {twin ? ', with its mirror on the other half' : ''}. Fold it on the centre and stitch from the line to the point; the cutting line goes straight across it.
      </p>
      <NumField key={`dp-${id}`} label="Centre, from the start of the line" mm={Math.round(d.t * L * 10) / 10} unit={unit} min={0} max={L} testId="dart-pos" onChange={(mm) => set('moved along the line', { t: mm / L })} />
      <NumField key={`dw-${id}`} label="Width at the line" mm={d.width} unit={unit} min={DART_LIMITS.width[0]} max={DART_LIMITS.width[1]} testId="dart-width" onChange={(mm) => set(`width ${f(mm)}`, { width: mm })} />
      <NumField key={`dl-${id}`} label="Length to the point" mm={d.length} unit={unit} min={DART_LIMITS.length[0]} max={DART_LIMITS.length[1]} testId="dart-length" onChange={(mm) => set(`length ${f(mm)}`, { length: mm })} />
      <NumField key={`da-${id}`} label="Tilt from square to the line" mm={d.angle} unit={unit} raw="deg" min={DART_LIMITS.angle[0]} max={DART_LIMITS.angle[1]} testId="dart-angle" onChange={(deg) => set(`tilted ${deg}°`, { angle: deg })} />
      {shown && (
        <p className="sub">
          The {nm} now sews to {f(edgeLength(shown))} ({f(L - edgeLength(shown))} taken up by {dartsOf(shapesAll, base).filter((x) => x.edgeId === d.edgeId).length > 1 ? 'its darts' : 'the dart'}). If it sews to another piece, true it up in the line's properties.
        </p>
      )}
      <div className="row">
        <button onClick={() => setSelection({ kind: 'edge', piece: base, edge: d.edgeId })} data-testid="dart-line">
          Line properties
        </button>
        <button onClick={deleteSelected} data-testid="dart-delete">
          Delete dart
        </button>
      </div>
      <p className="sub">With the Dart tool (D), drag the diamond at the point to lengthen or tilt the dart.</p>
    </>
  );
}

export function edgeInspector(ctx: InspectorCtx, base: string, edgeId: string) {
  const { addDartOn, basePattern, edgeAnchor, f, fs, nodes, pattern, setEdgeAnchor, setSelection, setShapeOpts, shapeOnce, shapeOpts, shapesAll, unit } = ctx;
  const shownPieceOf = (base: string) => pattern.pieces.find((x) => basePieceId(x.id) === base && !isLeftTwin(x.id))!;
  const piece = shownPieceOf(base);
  const e = piece.edges.find((x) => x.id === edgeId);
  if (!e) return <p className="sub">This line is not on the pattern now.</p>;
  const lists = nodes[base];
  const bp = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
  const i = bp.edges.findIndex((x) => x.id === edgeId);
  const startKey = lists[i][0].key;
  const endKey = lists[(i + 1) % lists.length][0].key;
  const straight = lists[i].length === 1 && !lists[i][0].hout && !lists[(i + 1) % lists.length][0].hin;
  const L = edgeLength(e);
  // darts fold away part of the line: exact lengths are set on the sewn length
  const take = Math.max(0, shapedEdgeLength(basePattern, shapesAll, base, edgeId) - L);
  const lineDarts = dartsOf(shapesAll, base).filter((d) => d.edgeId === edgeId);
  const instance = piece.id;
  const seam = pattern.seams.find((sm) => (sm.a.piece === instance && sm.a.edge === edgeId) || (sm.b.piece === instance && sm.b.edge === edgeId));
  const partner = seam && (seam.a.piece === instance && seam.a.edge === edgeId ? seam.b : seam.a);
  const partnerLen = partner ? edgeLength(pattern.pieces.find((x) => x.id === partner.piece)!.edges.find((x) => x.id === partner.edge)!) : null;
  const ch = { x: e.points[e.points.length - 1].x - e.points[0].x, y: e.points[e.points.length - 1].y - e.points[0].y };
  const chL = Math.hypot(ch.x, ch.y) || 1;
  const outward = v(ch.y / chL, -ch.x / chL);
  const nm = edgeLabel(edgeId);
  return (
    <>
      <h2>{nm}</h2>
      <p className="sub">
        Line on the {pieceTitle(base)}, from the {nodeName(bp, startKey)} to the {nodeName(bp, endKey)}. Measured on the sewing line.
      </p>
      <NumField key={`len-${base}-${edgeId}`} label="Sewing length" mm={L} unit={unit} min={5} max={3000} testId="edge-length" onChange={(mm) => shapeOnce(`${nm} set to ${f(mm)}`, (layer, others) => setEdgeLength(layer, others, basePattern, base, edgeId, mm + take, edgeAnchor, shapeOpts))} />
      <div className="seg" role="group" aria-label="Which end stays fixed">
        <button className={edgeAnchor === 'start' ? 'on' : ''} onClick={() => setEdgeAnchor('start')} title="This end stays where it is">
          Keep {nodeName(bp, startKey)}
        </button>
        <button className={edgeAnchor === 'end' ? 'on' : ''} onClick={() => setEdgeAnchor('end')} title="This end stays where it is">
          Keep {nodeName(bp, endKey)}
        </button>
      </div>
      {straight && (
        <NumField key={`ang-${base}-${edgeId}`} label="Angle from horizontal" mm={Math.round(edgeAngle(e.points) * 10) / 10} unit={unit} raw="deg" min={-180} max={180} testId="edge-angle" onChange={(deg) => shapeOnce(`${nm} turned to ${deg}°`, (layer, others) => setEdgeAngle(layer, others, basePattern, base, edgeId, deg, edgeAnchor, shapeOpts))} />
      )}
      <NumField key={`mv-${base}-${edgeId}`} label="Move out (parallel)" mm={0} unit={unit} signed testId="edge-move" help="Positive moves the line outwards (longer or wider), negative inwards. The ends move with it." onChange={(mm) => shapeOnce(`${nm} moved ${fs(mm)}`, (layer) => moveEdge(layer, basePattern, base, edgeId, v(outward.x * mm, outward.y * mm), shapeOpts))} />
      {partner && partnerLen !== null && (
        <>
          <h3>Sews to</h3>
          <p>
            {edgeLabel(partner.edge)} on the {basePieceId(partner.piece)}: <b>{f(partnerLen)}</b>{' '}
            {Math.abs(partnerLen - L) <= 2 ? <span className="ok">lengths match</span> : <span className="warn">differs by {f(Math.abs(partnerLen - L))}</span>}
          </p>
          {Math.abs(partnerLen - L) > 0.05 && (
            <button onClick={() => shapeOnce(`Trued the ${nm.toLowerCase()} to ${f(partnerLen)}`, (layer, others) => setEdgeLength(layer, others, basePattern, base, edgeId, partnerLen + take, edgeAnchor, shapeOpts))} data-testid="true-up">
              True up to {f(partnerLen)}
            </button>
          )}
        </>
      )}
      {(() => {
        // the matching seam on the other piece (front side seam <-> back side seam), and whether it follows
        const partners = [...seamPartners(basePattern, base)].filter(([, edges]) => edges.has(edgeId)).map(([other]) => other);
        const followsSleeve = edgeId.startsWith('armhole') && basePattern.pieces.some((x) => basePieceId(x.id) === 'sleeve');
        if (!partners.length && !followsSleeve) return null;
        const ids = shapeOpts.mirror && mirrorEdgeId(edgeId) !== edgeId ? [edgeId, mirrorEdgeId(edgeId)] : [edgeId];
        const own = (shapeOpts.unlinked ?? []).includes(edgeId);
        const together = shapeOpts.link && !own;
        const what = partners.length ? `the ${partners.map((x) => pieceTitle(x)).join(' and ')} ${nm.toLowerCase()}` : 'the sleeve head';
        return (
          <>
            <h3>Matching seam</h3>
            <div className="seg link-seg" role="group" aria-label="How this seam moves">
              <button
                className={together ? 'on' : ''}
                data-testid="seam-together"
                onClick={() => setShapeOpts({ ...shapeOpts, link: true, unlinked: (shapeOpts.unlinked ?? []).filter((x) => !ids.includes(x)) })}
                title={`Moving this seam moves ${what} the same way, so they still sew together`}
              >
                🔗 With {partners.length ? partners.map((x) => pieceTitle(x)).join(' and ') : 'sleeve'}
              </button>
              <button
                className={together ? '' : 'on'}
                data-testid="seam-own"
                onClick={() => setShapeOpts({ ...shapeOpts, unlinked: [...new Set([...(shapeOpts.unlinked ?? []), ...ids])] })}
                title="Only this seam moves"
              >
                On its own
              </button>
            </div>
            <p className="sub">
              {together ? `Edits here also move ${what}.` : `Edits here move only this ${nm.toLowerCase()}; ${what} stays.`} Hold Alt while dragging to do the other for one drag.
            </p>
          </>
        );
      })()}
      <h3>Darts</h3>
      {lineDarts.length > 0 && (
        <ul className="seams">
          {lineDarts.map((d) => (
            <li key={d.id}>
              <a href="#" onClick={(ev) => (ev.preventDefault(), setSelection({ kind: 'dart', piece: base, id: d.id }))}>
                Dart {f(d.width)} wide, {f(d.length)} long
              </a>
            </li>
          ))}
        </ul>
      )}
      <button onClick={() => addDartOn(base, edgeId)} data-testid="add-dart">
        Add a dart here
      </button>
      <p className="sub">Drag the line on the mat to move it parallel; hold Shift to move it freely. Use the Seam Pen to add points and curves, and the Dart tool (D) to click darts in anywhere.</p>
    </>
  );
}

