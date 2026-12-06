// The texture layer editor in the Properties panel: each piece's stack of
// prints, dyes, topstitching, motifs, embroidery and trims over its fabric, and
// the settings of one texture layer. Changes show on the cutting mat and in the
// fitting mirror (relief and shine show only in the mirror).
import type { Selection } from '../Canvas';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';
import { bounds } from '../../core/geometry';
import { sewingLoop } from '../../core/pattern';
import { EDGE_NAMES, basePieceId } from '../../core/tools';
import { BLEND_MODES, BlendMode, StackEntry, TEXTURE_KINDS, describeEntry, entryLook, pieceStack } from '../../core/textureLayers';
import type { EntryRef } from '../app/textureActions';
import { PIECE_NAMES } from '../app/helpers';
import { Eye } from '../Panels';

const edgeName = (id: string) => EDGE_NAMES[id] ?? id;
const entryName = (ctx: InspectorCtx, e: StackEntry) => (e.kind === 'layer' ? e.item.name : ctx.project.assets[e.item.assetId]?.name ?? e.item.assetId);
const entrySel = (e: StackEntry): Selection => (e.kind === 'layer' ? { kind: 'texture', id: e.id } : { kind: e.kind, id: e.id });
const entryIcon = (ctx: InspectorCtx, e: StackEntry) =>
  e.kind === 'layer' ? TEXTURE_KINDS.find((k) => k.id === e.item.kind)!.icon : e.kind === 'trim' ? '〰' : ctx.project.assets[e.item.assetId]?.recipe?.library === 'embroidery' ? '✿' : '✦';

/** A 0..1 value as a percentage slider. */
function Pct({ label, value, onChange, testId, hint }: { label: string; value: number; onChange(v: number, done: boolean): void; testId?: string; hint?: string }) {
  return (
    <label className="field slider" title={hint}>
      <span className="field-label">{label}</span>
      <span className="field-input">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(value * 100)}
          aria-label={label}
          data-testid={testId}
          onChange={(e) => onChange(Number(e.target.value) / 100, false)}
        />
        <span className="pct">{Math.round(value * 100)}%</span>
      </span>
    </label>
  );
}

/** Opacity, blend mode, relief and shine of any stack entry. */
export function lookControls(ctx: InspectorCtx, e: StackEntry) {
  const { tex } = ctx;
  const look = entryLook(e, ctx.project.assets);
  const ref: EntryRef = { kind: e.kind, id: e.id };
  const name = entryName(ctx, e);
  return (
    <div className="look" data-testid="texture-look">
      <h3>Look</h3>
      <Pct label="Opacity" value={look.opacity} testId="look-opacity" onChange={(v) => tex.look(ref, { opacity: v }, `${name}: opacity ${Math.round(v * 100)}%`, `look-o-${e.id}`)} />
      <label className="field">
        <span className="field-label">Blend</span>
        <select value={look.blend} aria-label="Blend mode" data-testid="look-blend" title={BLEND_MODES.find((b) => b.id === look.blend)?.hint} onChange={(ev) => tex.look(ref, { blend: ev.target.value as BlendMode }, `${name}: blend ${ev.target.value}`)}>
          {BLEND_MODES.map((b) => (
            <option key={b.id} value={b.id} title={b.hint}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <Pct label="Relief" value={look.relief} testId="look-relief" hint="How raised it looks in the mirror: thick embroidery and braid catch the light" onChange={(v) => tex.look(ref, { relief: v }, `${name}: relief ${Math.round(v * 100)}%`, `look-r-${e.id}`)} />
      <Pct label="Shine" value={look.shine} testId="look-shine" hint="How glossy it looks in the mirror: satin stitch and metallic thread shine, cotton is matt" onChange={(v) => tex.look(ref, { shine: v }, `${name}: shine ${Math.round(v * 100)}%`, `look-s-${e.id}`)} />
      <p className="sub">Relief and shine show in the fitting mirror.</p>
    </div>
  );
}

/** The stack of one piece, top first, with the fabric at the bottom. */
export function textureStack(ctx: InspectorCtx, pieceId: string) {
  const { project, tex, setSelection } = ctx;
  const base = basePieceId(pieceId);
  const stack = pieceStack(project, base);
  const fill = project.pieceFabrics[base];
  const fabricName = project.assets[fill?.assetId ?? project.fabric.assetId]?.name ?? 'Fabric';
  return (
    <div className="tex-stack" data-testid="texture-stack">
      <h3>Texture layers</h3>
      <div className="row tex-add">
        {TEXTURE_KINDS.map((k) => (
          <button key={k.id} onClick={() => tex.add(k.id, base)} title={k.hint} data-testid={`tex-add-${k.id}`}>
            + {k.label}
          </button>
        ))}
      </div>
      <ul className="tex-list">
        {[...stack].reverse().map((e, i) => {
          const look = entryLook(e, project.assets);
          const top = i === 0;
          const bottom = i === stack.length - 1;
          return (
            <li key={e.id} className={`tex-row ${look.visible ? '' : 'hidden'}`} data-testid={`tex-row-${e.id}`}>
              <Eye on={look.visible} label={entryName(ctx, e)} onClick={() => tex.look({ kind: e.kind, id: e.id }, { hidden: look.visible }, `${look.visible ? 'Hid' : 'Showed'} ${entryName(ctx, e)}`)} />
              <button className="tex-name" onClick={() => setSelection(entrySel(e))} data-testid={`tex-pick-${e.id}`}>
                <span className="tex-icon">{entryIcon(ctx, e)}</span>
                <span className="lname">
                  {entryName(ctx, e)}
                  <small>{describeEntry(e, project.assets, edgeName)}</small>
                </span>
              </button>
              <button className="mh-icon" disabled={top} onClick={() => tex.move(base, e.id, 1)} aria-label="Move up" title="Move up (over the layer above)" data-testid={`tex-up-${e.id}`}>
                ▲
              </button>
              <button className="mh-icon" disabled={bottom} onClick={() => tex.move(base, e.id, -1)} aria-label="Move down" title="Move down" data-testid={`tex-down-${e.id}`}>
                ▼
              </button>
            </li>
          );
        })}
        <li className="tex-row base">
          <span className="eye-space lock" title="The fabric is the base layer">
            ▣
          </span>
          <button className="tex-name" onClick={() => setSelection(fill ? { kind: 'piece', id: base } : { kind: 'fabric' })}>
            <span className="swatch" style={{ backgroundImage: `url("${project.assets[fill?.assetId ?? project.fabric.assetId]?.dataUrl ?? ''}")` }} />
            <span className="lname">
              {fabricName}
              <small>{fill ? 'Fabric Fill' : 'main fabric'}</small>
            </span>
          </button>
        </li>
      </ul>
      {stack.length === 0 && <p className="sub">Add a print, a dye or topstitching here. Motif Stamp (S) and trims add theirs too.</p>}
    </div>
  );
}

export function textureInspector(ctx: InspectorCtx, s: Extract<Selection, { kind: 'texture' }>) {
  const { project, tex, unit, pattern, fabricAssets, setSelection, f } = ctx;
  const l = project.textureLayers?.find((x) => x.id === s.id);
  if (!l) return <p className="sub">This texture layer was removed.</p>;
  const piece = pattern.pieces.find((pc) => basePieceId(pc.id) === l.pieceId);
  const box = piece ? bounds(sewingLoop(piece)) : { minY: 0, maxY: 1000 };
  const set = (fn: Parameters<typeof tex.set>[1], label: string, key?: string) => tex.set(l.id, fn, `${l.name}: ${label}`, key);
  const entry: StackEntry = { kind: 'layer', id: l.id, item: l };
  const pieceName = PIECE_NAMES[l.pieceId] ?? l.pieceId;
  const kind = TEXTURE_KINDS.find((k) => k.id === l.kind)!;
  return (
    <div data-testid="texture-inspector">
      <h2>
        {kind.icon} {kind.label} layer
      </h2>
      <p className="sub">
        On the {pieceName.toLowerCase()}. {kind.hint}.
      </p>
      <label className="field">
        <span className="field-label">Name</span>
        <input value={l.name} onChange={(e) => set((x) => (x.name = e.target.value), 'renamed', `tex-name-${l.id}`)} data-testid="tex-name" />
      </label>
      <label className="check">
        <input type="checkbox" checked={l.visible} onChange={() => set((x) => (x.visible = !x.visible), l.visible ? 'hidden' : 'shown')} /> Visible
      </label>

      {l.kind === 'print' && (
        <>
          <h3>Print</h3>
          <label className="field">
            <span className="field-label">Fabric or print</span>
            <select value={l.assetId ?? ''} aria-label="Print" data-testid="tex-asset" onChange={(e) => set((x) => ((x.assetId = e.target.value), (x.name = fabricAssets.find((a) => a.id === e.target.value)?.name ?? x.name)), 'print changed')}>
              {fabricAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => ctx.setLibTab('print')}>Print library…</button>
          <h3>Transform</h3>
          <NumField label="Repeat width (real)" mm={l.repeatWidthMm ?? 300} unit={unit} min={10} max={2000} testId="tex-repeat" onChange={(mm) => set((x) => (x.repeatWidthMm = mm), `repeat ${f(mm)}`)} />
          <NumField label="Rotation" mm={l.rotationDeg ?? 0} unit={unit} raw="deg" min={-180} max={180} testId="tex-rotation" onChange={(n) => set((x) => (x.rotationDeg = n), `rotated ${n}°`)} />
          <NumField label="Move across" mm={l.offsetXMm ?? 0} unit={unit} signed min={-2000} max={2000} testId="tex-offx" onChange={(mm) => set((x) => (x.offsetXMm = mm), 'moved')} />
          <NumField label="Move down" mm={l.offsetYMm ?? 0} unit={unit} signed min={-2000} max={2000} testId="tex-offy" onChange={(mm) => set((x) => (x.offsetYMm = mm), 'moved')} />
        </>
      )}

      {l.kind === 'colour' && (
        <>
          <h3>Colour</h3>
          <label className="field">
            <span className="field-label">{l.fadeTo ? 'Top colour' : 'Colour'}</span>
            <input type="color" value={l.colour ?? '#ffffff'} data-testid="tex-colour" onChange={(e) => set((x) => (x.colour = e.target.value), 'colour', `tex-c-${l.id}`)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={!!l.fadeTo} data-testid="tex-fade" onChange={() => set((x) => (x.fadeTo = x.fadeTo ? undefined : '#ffffff'), l.fadeTo ? 'one colour' : 'fade (dip-dye)')} /> Fade into a second colour (dip-dye)
          </label>
          {l.fadeTo && (
            <label className="field">
              <span className="field-label">Bottom colour</span>
              <input type="color" value={l.fadeTo} onChange={(e) => set((x) => (x.fadeTo = e.target.value), 'fade colour', `tex-c2-${l.id}`)} />
            </label>
          )}
        </>
      )}

      {(l.kind === 'print' || l.kind === 'colour') && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={!!l.band}
              data-testid="tex-band"
              onChange={() => set((x) => (x.band = x.band ? undefined : { top: Math.round(box.maxY - 150), bottom: Math.round(box.maxY + 30) }), l.band ? 'whole piece' : 'band at the hem')}
            />{' '}
            Only a band (a border at the hem)
          </label>
          {l.band && (
            <>
              <NumField label="Band from (down from shoulder)" mm={l.band.top} unit={unit} min={Math.round(box.minY) - 50} max={Math.round(box.maxY) + 50} testId="tex-band-top" onChange={(mm) => set((x) => (x.band!.top = mm), `band from ${f(mm)}`)} />
              <NumField label="Band to" mm={l.band.bottom} unit={unit} min={Math.round(box.minY) - 50} max={Math.round(box.maxY) + 50} testId="tex-band-bottom" onChange={(mm) => set((x) => (x.band!.bottom = mm), `band to ${f(mm)}`)} />
            </>
          )}
        </>
      )}

      {l.kind === 'stitch' && (
        <>
          <h3>Stitching</h3>
          <label className="field">
            <span className="field-label">Along</span>
            <select value={l.edgeId ?? 'all'} aria-label="Edge" data-testid="tex-edge" onChange={(e) => set((x) => (x.edgeId = e.target.value), `along the ${e.target.value === 'all' ? 'whole edge' : edgeName(e.target.value).toLowerCase()}`)}>
              <option value="all">Every edge</option>
              {(piece?.edges ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {edgeName(e.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Thread</span>
            <input type="color" value={l.colour ?? '#f3e7c9'} data-testid="tex-thread" onChange={(e) => set((x) => (x.colour = e.target.value), 'thread colour', `tex-t-${l.id}`)} />
          </label>
          <NumField label="In from the seam" mm={l.insetMm ?? 6} unit={unit} min={1} max={80} testId="tex-inset" onChange={(mm) => set((x) => (x.insetMm = mm), `in ${f(mm)}`)} />
          <NumField label="Stitch length" mm={l.stitchMm ?? 3} unit={unit} min={1} max={12} testId="tex-stitch" onChange={(mm) => set((x) => (x.stitchMm = mm), `stitch ${f(mm)}`)} />
          <label className="check">
            <input type="checkbox" checked={(l.rows ?? 1) === 2} data-testid="tex-twin" onChange={() => set((x) => (x.rows = (x.rows ?? 1) === 2 ? 1 : 2), (l.rows ?? 1) === 2 ? 'one row' : 'twin needle')} /> Two rows (twin needle)
          </label>
          {(l.rows ?? 1) === 2 && <NumField label="Between rows" mm={l.rowGapMm ?? 6} unit={unit} min={2} max={40} onChange={(mm) => set((x) => (x.rowGapMm = mm), `rows ${f(mm)} apart`)} />}
        </>
      )}

      {lookControls(ctx, entry)}
      <div className="row">
        <button onClick={() => setSelection({ kind: 'piece', id: l.pieceId })} data-testid="tex-back">
          All layers on the {pieceName.toLowerCase()}
        </button>
        <button onClick={() => tex.remove(l.id)} data-testid="tex-delete">
          Delete layer
        </button>
      </div>
    </div>
  );
}
