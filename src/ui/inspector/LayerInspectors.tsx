import type { Selection } from '../Canvas';
import { Dims } from './Dims';
import { resolveAutoParams } from '../../core/garment';
import { printablePieces } from '../../core/kaftan';
import { hasShape, mergeIntoBlock, paramLabel } from '../../core/layers';
import { projectGarment } from '../../core/project';
import { basePieceId } from '../../core/tools';
import { PIECE_NAMES } from '../app/helpers';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';
import { lookControls, textureStack } from './TextureInspector';

export function pieceInspector(ctx: InspectorCtx, s: Extract<Selection, { kind: 'piece' }>, drawn = false) {
  const { diagnostics, f, hiddenPieces, onFill, pattern, project, togglePiece, unit, update } = ctx;
  const piece = pattern.pieces.find((x) => basePieceId(x.id) === s.id);
  if (!piece) return null;
  const fill = project.pieceFabrics[s.id];
  return (
    <>
      {!drawn && <h2>{PIECE_NAMES[s.id] ?? piece.name}</h2>}
      {!drawn && <p className="sub">
        {(() => {
          const pr = printablePieces(pattern).find((x) => x.id === s.id);
          const n = pr?.cutQuantity ?? 1;
          return `Cut ${n}${pr?.mirror === 'mirror-pair' ? ' (a mirrored pair)' : ''}`;
        })()}{' '}
        {pattern.pieces.filter((x) => basePieceId(x.id) === s.id).length === 1 && piece.name !== PIECE_NAMES[s.id] ? `(${piece.name})` : ''} · {piece.edges.length} edges · {piece.notches.length} notches
      </p>}
      <label className="check">
        <input type="checkbox" checked={!hiddenPieces.has(s.id)} onChange={() => togglePiece(s.id)} /> Show on the cutting mat
      </label>
      <h3>Fabric</h3>
      {fill ? (
        <>
          <p>
            Cut from <b>{project.assets[fill.assetId]?.name ?? fill.assetId}</b> (Fabric Fill).
          </p>
          <NumField label="Repeat width (real)" mm={fill.repeatWidthMm} unit={unit} min={10} max={2000} onChange={(mm) => update((p) => ((p.pieceFabrics[s.id].repeatWidthMm = mm), p), `${PIECE_NAMES[s.id]} repeat width ${f(mm)}`)} />
          <button onClick={() => onFill(s.id, true)}>Use the main fabric</button>
        </>
      ) : (
        <p className="sub">Main fabric. Pick Fabric Fill (F) and click this piece to cut it from another fabric.</p>
      )}
      {textureStack(ctx, s.id)}
      {!drawn && <h3>Seams on this piece</h3>}
      {!drawn && <ul className="seams">
        {diagnostics.seams
          .filter((x) => pattern.seams.find((sm) => sm.id === x.seamId && (basePieceId(sm.a.piece) === s.id || basePieceId(sm.b.piece) === s.id)))
          .map((x) => (
            <li key={x.seamId} className={x.ok ? '' : 'bad'}>
              {x.name}: {f(x.lengthA)} / {f(x.lengthB)}
            </li>
          ))}
      </ul>}
    </>
  );
}

export function alterationInspector(ctx: InspectorCtx, s: Extract<Selection, { kind: 'alteration' }>) {
  const { deleteSelected, design, f, fs, garment, pattern, project, setAlteration, setSelection, toggleAlteration, unit, update } = ctx;
  const a = project.alterations.find((x) => x.id === s.id);
  if (!a) return <p className="sub">This alteration was removed.</p>;
  const keys = Object.keys(a.deltas);
  const unused = garment.params.filter((i) => !keys.includes(i.key) && i.group !== 'allowance' && i.group !== 'style' && (!garment.paramShown || garment.paramShown(i.key, design)));
  return (
    <>
      <h2>Alteration layer</h2>
      <p className="sub">An adjustment on top of the block. Hide it to compare, merge it into the block to keep it, or delete it.</p>
      <label className="field">
        <span className="field-label">Name</span>
        <input value={a.name} onChange={(e) => setAlteration(a.id, (x) => (x.name = e.target.value), 'Renamed alteration', `name-${a.id}`)} data-testid="alt-name" />
      </label>
      <label className="check">
        <input type="checkbox" checked={a.visible} onChange={() => toggleAlteration(a.id)} /> Visible (applied to the pattern)
      </label>
      <h3>Changes</h3>
      {keys.map((k) => (
        <div key={k} className="delta">
          <NumField
            label={paramLabel(k, garment)}
            mm={a.deltas[k] ?? 0}
            unit={unit}
            signed
            testId={`alt-${k}`}
            onChange={(mm) => setAlteration(a.id, (x) => (x.deltas[k] = mm), `${a.name}: ${paramLabel(k, garment)} ${fs(mm)}`)}
          />
          <span className="sub">
            block {f(project.garment[k])} → {f(design[k])}
          </span>
        </div>
      ))}
      {unused.length > 0 && (
        <select
          value=""
          aria-label="Add a change"
          onChange={(e) => {
            const k = e.target.value;
            if (k) setAlteration(a.id, (x) => (x.deltas[k] = 0), `${a.name}: added ${paramLabel(k, garment)}`);
          }}
        >
          <option value="">Add a change…</option>
          {unused.map((i) => (
            <option key={i.key} value={i.key}>
              {i.label}
            </option>
          ))}
        </select>
      )}
      <div className="row">
        <button
          onClick={() => {
            update((p) => {
              const layer = p.alterations.find((x) => x.id === a.id)!;
              p.garment = mergeIntoBlock(resolveAutoParams(projectGarment(p), p.client.measurements, p.garment, [layer]), layer, projectGarment(p).params);
              p.alterations = p.alterations.filter((x) => x.id !== a.id);
              return p;
            }, `Merged "${a.name}" into the block`);
            setSelection({ kind: 'block' });
          }}
          data-testid="merge-alteration"
          disabled={hasShape(a)}
          title={hasShape(a) ? 'Freehand points stay as a layer: the block is drafted from numbers, so it cannot hold them' : 'Like Merge Down: the change becomes part of the block'}
        >
          Merge into block
        </button>
        <button onClick={deleteSelected}>Delete layer</button>
      </div>
      <Dims pattern={pattern} f={f} />
    </>
  );
}

export function motifInspector(ctx: InspectorCtx, s: Extract<Selection, { kind: 'motif' }>) {
  const { deleteSelected, paletteSelect, project, recolourMotif, setMotif, unit } = ctx;
  const m = project.motifs.find((x) => x.id === s.id);
  if (!m) return <p className="sub">This motif was removed.</p>;
  return (
    <>
      <h2>{project.assets[m.assetId]?.name ?? m.assetId}</h2>
      <p className="sub">Motif on the {m.pieceId}. Drag its dashed circle with Reshape (V) to move it.</p>
      <label className="check">
        <input type="checkbox" checked={!m.hidden} onChange={() => setMotif(m.id, (x) => (x.hidden = !x.hidden), m.hidden ? 'Showed motif' : 'Hid motif')} /> Visible
      </label>
      <NumField label="Across from centre" mm={m.x} unit={unit} min={-600} max={600} testId={`motif-x-${m.id}`} onChange={(n) => setMotif(m.id, (x) => (x.x = n), 'Motif moved')} />
      <NumField label="Down from shoulder" mm={m.y} unit={unit} min={-100} max={1800} testId={`motif-y-${m.id}`} onChange={(n) => setMotif(m.id, (x) => (x.y = n), 'Motif moved')} />
      <NumField label="Width" mm={m.widthMm} unit={unit} min={10} max={800} onChange={(n) => setMotif(m.id, (x) => (x.widthMm = n), 'Motif resized')} />
      <label className="field">
        <span className="field-label">Colourway</span>
        {paletteSelect(project.assets[m.assetId]?.recipe?.paletteId ?? '', (id) => recolourMotif(m.id, id), 'motif-colourway')}
      </label>
      <NumField label="Rotation" mm={m.rotationDeg} unit={unit} raw="deg" min={-180} max={180} onChange={(n) => setMotif(m.id, (x) => (x.rotationDeg = n), 'Motif rotated')} />
      {lookControls(ctx, { kind: 'motif', id: m.id, item: m })}
      <button onClick={deleteSelected}>Delete motif</button>
    </>
  );
}

export function trimInspector(ctx: InspectorCtx, s: Extract<Selection, { kind: 'trim' }>) {
  const { deleteSelected, project, unit, update } = ctx;
  const t = project.trims.find((x) => x.id === s.id);
  if (!t) return <p className="sub">This trim was removed.</p>;
  return (
    <>
      <h2>{project.assets[t.assetId]?.name ?? t.assetId}</h2>
      <p className="sub">
        Trim along the {t.pieceId} {t.edgeId}.
      </p>
      <label className="check">
        <input type="checkbox" checked={!t.hidden} onChange={() => ctx.tex.look({ kind: 'trim', id: t.id }, { hidden: !t.hidden }, t.hidden ? 'Showed trim' : 'Hid trim')} /> Visible
      </label>
      <NumField label="Width" mm={t.widthMm} unit={unit} min={5} max={120} onChange={(n) => update((p) => ((p.trims.find((x) => x.id === t.id)!.widthMm = n), p), 'Trim width')} />
      {lookControls(ctx, { kind: 'trim', id: t.id, item: t })}
      <button onClick={deleteSelected}>Remove trim</button>
    </>
  );
}
