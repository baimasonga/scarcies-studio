import { Dims } from './Dims';
import { blockFromProject, mergeBlocks, serializeBlocks } from '../../core/blocks';
import { garmentDef } from '../../core/garments';
import { paramLabel } from '../../core/layers';
import { draftProject, retargetTrims } from '../../core/project';
import { openText, saveBytes } from '../../platform';
import { BLOCKS_FILTER } from '../app/helpers';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';

export function blockInspector(ctx: InspectorCtx) {
  const { blockForm, blocks, changeBlocks, design, f, garment, newProject, pattern, project, setBlockForm, setNotice, setPartsTab, unit, update } = ctx;
  return (
    <>
      <h2>{garment.name} block</h2>
      <p className="sub">
        The base layer, from template "{project.template.name}". Alteration layers add to it; values with alterations are shown in brackets.
      </p>
      {garment.params.some((i) => i.group === 'style') && (
        <div className="part-picks" data-testid="part-picks">
          <h3>Parts</h3>
          {garment.params.filter((i) => i.group === 'style').map((info) => (
            <label key={info.key} className="field">
              <span className="field-label">{info.label}</span>
              <select
                value={Math.round(project.garment[info.key] ?? 0)}
                onChange={(e) => update((p) => ((p.garment[info.key] = Number(e.target.value)), (p.trims = retargetTrims(p.trims, draftProject(p))), p), `${info.label}: ${info.choices![Number(e.target.value)]}`)}
                data-testid={`g-${info.key}`}
              >
                {info.choices!.map((c, k) => (
                  <option key={k} value={k}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button className="wide" onClick={() => setPartsTab('build')}>
            Open the parts library…
          </button>
        </div>
      )}
      {(['design', 'ease', 'allowance'] as const).map((group) => (
        <div key={group}>
          <h3>{group === 'design' ? 'Design' : group === 'ease' ? 'Ease (added to the body)' : 'Seam allowances (outside sewing line)'}</h3>
          {garment.params.filter((i) => i.group === group && (!garment.paramShown || garment.paramShown(i.key, design))).map((info) => (
            <NumField
              key={info.key}
              label={design[info.key] !== project.garment[info.key] ? `${info.label} [${f(design[info.key])}]` : info.label}
              mm={project.garment[info.key]}
              unit={unit}
              min={info.min}
              max={info.max}
              help={info.note}
              testId={`g-${info.key}`}
              onChange={(mm) => update((p) => ((p.garment[info.key] = mm), p), `Block: ${paramLabel(info.key, garment)} ${f(mm)}`)}
            />
          ))}
        </div>
      ))}
      <Dims pattern={pattern} f={f} />
      <h3>Workshop blocks</h3>
      <p className="sub">Save this design (the block with its visible alterations and shape edits) as your own starting point. It appears under New from template. Fabric and embellishments are not saved with it.</p>
      {blockForm ? (
        <div className="block-form">
          <label className="field">
            <span className="field-label">Block name</span>
            <input value={blockForm.name} onChange={(e) => setBlockForm({ ...blockForm, name: e.target.value })} data-testid="block-name" />
          </label>
          <label className="field">
            <span className="field-label">Note</span>
            <input value={blockForm.note} placeholder="Who it suits, what was changed" onChange={(e) => setBlockForm({ ...blockForm, note: e.target.value })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={blockForm.keepClient} onChange={(e) => setBlockForm({ ...blockForm, keepClient: e.target.checked })} />
            Keep {project.client.name}'s measurements with it (untick for a house block on standard measurements)
          </label>
          <div className="row">
            <button
              className="primary"
              data-testid="block-save"
              onClick={() => {
                const b = blockFromProject(project, blockForm.name, blockForm.note, blockForm.keepClient);
                changeBlocks({ version: 1, blocks: [...blocks.blocks, b] });
                setBlockForm(null);
                setNotice({ kind: 'info', text: `Saved the workshop block "${b.name}". Start a new project from it under New from template.` });
              }}
            >
              Save block
            </button>
            <button onClick={() => setBlockForm(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setBlockForm({ name: `${garment.name}, ${project.client.name}`, note: '', keepClient: true })} data-testid="save-as-block">
          Save as workshop block…
        </button>
      )}
      {blocks.blocks.length > 0 && (
        <ul className="block-list" data-testid="block-list">
          {blocks.blocks.map((b) => (
            <li key={b.id}>
              <span className="lname">
                {b.name}
                <small>
                  {garmentDef(b.garmentType).name} · {b.client ? `fitted on ${b.client.name}` : 'standard measurements'} · {b.savedAt.slice(0, 10)}
                  {b.note ? ` · ${b.note}` : ''}
                </small>
              </span>
              <button onClick={() => newProject(`block:${b.id}`)} title="Start a new project from this block">
                Start
              </button>
              <button className="danger" title="Remove from this computer" onClick={() => changeBlocks({ version: 1, blocks: blocks.blocks.filter((x) => x.id !== b.id) })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <button
          onClick={async () => {
            const f = await openText(BLOCKS_FILTER);
            if (!f) return;
            try {
              const { library, added } = mergeBlocks(blocks, f.text);
              changeBlocks(library);
              setNotice({ kind: 'info', text: `Added ${added} block${added === 1 ? '' : 's'} from ${f.name}.` });
            } catch (e) {
              setNotice({ kind: 'error', text: (e as Error).message });
            }
          }}
        >
          Import blocks…
        </button>
        <button disabled={!blocks.blocks.length} onClick={() => saveBytes('Workshop blocks.scarcies-blocks', serializeBlocks(blocks), BLOCKS_FILTER, 'application/json')}>
          Export blocks…
        </button>
      </div>
    </>
  );
}
