import { MEASUREMENT_INFO, MeasurementKey, Unit } from '../../core/measurements';
import { MannequinPanel } from '../MannequinPanel';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';

export function clientInspector(ctx: InspectorCtx) {
  const { f, mProblems, mannequins, project, unit, update } = ctx;
  return (
    <>
      <h2>Client measurements</h2>
      <p className="sub">The body. Design changes never alter these.</p>
      <label className="field">
        <span className="field-label">Client name</span>
        <input value={project.client.name} onChange={(e) => update((p) => ((p.client.name = e.target.value), p), 'Client name', 'client-name')} />
      </label>
      <div className="seg" role="group" aria-label="Units">
        {(['cm', 'in'] as Unit[]).map((u) => (
          <button key={u} className={unit === u ? 'on' : ''} onClick={() => update((p) => ((p.client.unit = u), p), `Units: ${u}`)}>
            {u === 'cm' ? 'Centimetres' : 'Inches'}
          </button>
        ))}
      </div>
      {MEASUREMENT_INFO.map((info) => (
        <NumField
          key={info.key}
          label={info.label}
          mm={project.client.measurements[info.key]}
          unit={unit}
          min={info.min}
          max={info.max}
          help={`${info.how}\n\nAvatar: ${info.avatarUse}`}
          testId={`m-${info.key}`}
          onChange={(mm) => update((p) => ((p.client.measurements[info.key as MeasurementKey] = mm), p), `${info.label} ${f(mm)}`)}
        />
      ))}
      {mProblems.map((x) => (
        <p className="warn" key={x}>
          {x}
        </p>
      ))}
      <MannequinPanel
        avatar={project.avatar}
        garment={project.template.garment}
        onChange={(patch, label) => update((p) => ((p.avatar = { ...p.avatar, ...patch }), p), label)}
        onUseSizes={(id) => {
          const fig = mannequins?.figures.find((x) => x.id === id);
          if (fig) update((p) => ((p.client.measurements = { ...p.client.measurements, ...fig.typical }), p), 'Measurements from the body type');
        }}
      />
      <details>
        <summary>How to measure</summary>
        <ul className="howto">
          {MEASUREMENT_INFO.map((i) => (
            <li key={i.key}>
              <b>{i.label}.</b> {i.how}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
