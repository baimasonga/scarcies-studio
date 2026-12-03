import { bounds } from '../../core/geometry';
import { newId } from '../../core/layers';
import { basePieceId } from '../../core/tools';
import { MATERIALS, materialById } from '../../library';
import { FABRIC_PRESETS } from '../../sim/solver';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';

export function fabricInspector(ctx: InspectorCtx) {
  const { f, fabricAssets, fabricPhysics, findAsset, importFabric, paletteSelect, pattern, project, recolourMain, setLibTab, trimChoice, trimSpots, unit, update } = ctx;
  const asset = project.assets[project.fabric.assetId];
  return (
    <>
      <h2>Main fabric</h2>
      <p className="sub">Every piece is cut from this unless Fabric Fill gave it another.</p>
      <label className="field">
        <span className="field-label">Print</span>
        <select
          value={project.fabric.assetId}
          onChange={(e) =>
            update((p) => {
              const a = fabricAssets.find((x) => x.id === e.target.value)!;
              p.assets[a.id] = a;
              p.fabric.assetId = a.id;
              return p;
            }, 'Main fabric changed')
          }
        >
          {fabricAssets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button onClick={() => setLibTab('material')} data-testid="open-library-main">Fabric library…</button>
        <button onClick={importFabric}>Import fabric photo…</button>
      </div>
      <label className="field">
        <span className="field-label">Colourway</span>
        {paletteSelect(asset?.recipe?.paletteId ?? '', recolourMain, 'main-colourway')}
      </label>
      <label className="field">
        <span className="field-label">Fabric type</span>
        <select
          value={project.fabric.materialId ?? ''}
          data-testid="f-material"
          onChange={(e) =>
            update((p) => {
              const m = materialById(e.target.value);
              p.fabric.materialId = m?.id;
              if (m) p.fabric.presetId = m.drapeId;
              return p;
            }, `Fabric type: ${materialById(e.target.value)?.name ?? 'not set'}`)
          }
        >
          <option value="">Not set</option>
          {MATERIALS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      {project.fabric.materialId && materialById(project.fabric.materialId) && (
        <p className="sub">
          {materialById(project.fabric.materialId)!.fibre}; usually {materialById(project.fabric.materialId)!.widthCm.join(' to ')} cm wide. {materialById(project.fabric.materialId)!.note}
        </p>
      )}
      <NumField label="Repeat width (real)" mm={project.fabric.repeatWidthMm} unit={unit} min={10} max={2000} help="Measure one full repeat of the print across the fabric. The photo is scaled so one image width equals this." testId="f-repeat" onChange={(mm) => update((p) => ((p.fabric.repeatWidthMm = mm), p), `Repeat width ${f(mm)}`)} />
      <p className="sub">Repeat height {f((project.fabric.repeatWidthMm * (asset?.heightPx ?? 1)) / (asset?.widthPx ?? 1))} (from photo proportions)</p>
      <div className="seg" role="group" aria-label="Print direction">
        {(['warp', 'weft'] as const).map((d) => (
          <button key={d} className={project.fabric.direction === d ? 'on' : ''} onClick={() => update((p) => ((p.fabric.direction = d), p), d === 'warp' ? 'Print along grain' : 'Print across grain')}>
            {d === 'warp' ? 'Along grain' : 'Across grain'}
          </button>
        ))}
      </div>
      <NumField label="Rotation" mm={project.fabric.rotationDeg} unit={unit} raw="deg" min={-180} max={180} onChange={(n) => update((p) => ((p.fabric.rotationDeg = n), p), 'Print rotation')} />
      <NumField label="Offset across" mm={project.fabric.offsetXMm} unit={unit} min={-2000} max={2000} onChange={(n) => update((p) => ((p.fabric.offsetXMm = n), p), 'Print offset')} />
      <NumField label="Offset down" mm={project.fabric.offsetYMm} unit={unit} min={-2000} max={2000} onChange={(n) => update((p) => ((p.fabric.offsetYMm = n), p), 'Print offset')} />
      <label className="field">
        <span className="field-label">Drape (fabric type)</span>
        <select value={project.fabric.presetId} data-testid="f-preset" onChange={(e) => update((p) => ((p.fabric.presetId = e.target.value), p), `Drape: ${e.target.value}`)}>
          {FABRIC_PRESETS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <p className="sub">{fabricPhysics.note} Approximated: weight, bending stiffness, stretch resistance, friction. Not modelled: warp/weft differences, shear, fabric thickness.</p>
      <h3>Trims</h3>
      <div className="trim-choice">
        <span className="trim-swatch" style={{ backgroundImage: `url("${trimChoice.asset.dataUrl}")` }} />
        <span className="lname">
          {trimChoice.asset.name.split(' · ')[0]}
          <small>
            {trimChoice.asset.name.split(' · ')[1] ? `${trimChoice.asset.name.split(' · ')[1]} · ` : ''}
            {f(trimChoice.widthMm)} wide
          </small>
        </span>
        <button onClick={() => setLibTab('trim')} data-testid="choose-trim">Choose trim…</button>
      </div>
      {trimSpots.map(({ pid, edges, where }) => {
        const mine = project.trims.filter((t) => t.pieceId === pid && edges.includes(t.edgeId));
        const on = mine.length > 0;
        const piece = pattern.pieces.find((x) => basePieceId(x.id) === pid);
        const bb = piece ? bounds(piece.edges.flatMap((e) => e.points)) : null;
        const width = Math.round(Math.min(trimChoice.widthMm, bb ? 0.3 * Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) : trimChoice.widthMm));
        return (
          <label key={`${pid}.${edges.join()}`} className="check" data-testid={`trim-${pid}-${edges[0]}`}>
            <input
              type="checkbox"
              checked={on}
              onChange={() =>
                update((p) => {
                  if (on) p.trims = p.trims.filter((t) => !(t.pieceId === pid && edges.includes(t.edgeId)));
                  else {
                    p.assets[trimChoice.asset.id] = trimChoice.asset;
                    for (const edgeId of edges) p.trims.push({ id: newId('t'), assetId: trimChoice.asset.id, pieceId: pid, edgeId, widthMm: width });
                  }
                  return p;
                }, `${on ? 'Removed trim from' : `Added ${trimChoice.asset.name} on`} ${where}`)
              }
            />
            <span className="trim-spot">
              {where[0].toUpperCase() + where.slice(1)}
              {on && <small>{findAsset(mine[0].assetId)?.name ?? 'trim'}</small>}
            </span>
          </label>
        );
      })}
      {project.trims.some((t) => t.assetId !== trimChoice.asset.id) && (
        <button
          onClick={() =>
            update((p) => {
              p.assets[trimChoice.asset.id] = trimChoice.asset;
              for (const t of p.trims) t.assetId = trimChoice.asset.id;
              return p;
            }, `Trims: all in ${trimChoice.asset.name}`)
          }
        >
          Use {trimChoice.asset.name.split(' · ')[0]} on every trimmed edge
        </button>
      )}
    </>
  );
}
