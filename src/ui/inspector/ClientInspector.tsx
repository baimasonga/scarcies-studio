import { Fragment } from 'react';
import { MEASUREMENT_INFO, MEASUREMENT_GROUPS, Unit, isTaken } from '../../core/measurements';
import { MannequinPanel } from '../MannequinPanel';
import type { InspectorCtx } from './context';
import { NumField } from '../fields';

export function clientInspector(ctx: InspectorCtx) {
  const { clientBook, f, fitNotes, mProblems, mannequins, openMeasure, project, setOpenMeasure, unit, update } = ctx;
  return (
    <>
      <h2>Client measurements</h2>
      <p className="sub">The body. Design changes never alter these.</p>
      <div className="cb-bar" data-testid="client-book-bar">
        <span className="sub">{clientBook.linkedName ? `On ${clientBook.linkedName}'s card in the client book` : 'Not in the client book yet'}</span>
        <button onClick={clientBook.open} title="Pick a client from the book, or see their orders (Ctrl+Shift+B)" data-testid="cb-open">
          Client book…
        </button>
        <button onClick={clientBook.save} title="Keep these measurements on the client's card" data-testid="cb-save">
          {clientBook.linkedName ? 'Save to card' : 'Add to book'}
        </button>
      </div>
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
      {MEASUREMENT_GROUPS.map((g) => {
        const infos = MEASUREMENT_INFO.filter((i) => i.group === g.id);
        const fields = infos.map((info) => (
          <NumField
            key={info.key}
            label={info.label}
            mm={project.client.measurements[info.key] ?? 0}
            unit={unit}
            min={info.min}
            max={info.max}
            optional={g.id !== 'main'}
            estimate={info.estimate?.(project.client.measurements)}
            help={`${info.how}\n\nPattern: ${info.patternUse}\nAvatar: ${info.avatarUse}${info.book !== info.label ? `\n\nIn a measurement book: "${info.book}".` : ''}`}
            testId={`m-${info.key}`}
            onChange={(mm) =>
              update(
                (p) => {
                  if (mm > 0) p.client.measurements[info.key] = mm;
                  else delete p.client.measurements[info.key];
                  return p;
                },
                mm > 0 ? `${info.label} ${f(mm)}` : `${info.label} cleared`,
              )
            }
          />
        ));
        if (g.id === 'main') return <Fragment key={g.id}>{fields}</Fragment>;
        const taken = infos.filter((i) => isTaken(project.client.measurements, i.key)).length;
        return (
          <details key={g.id} className="mgroup" open={taken > 0 || openMeasure === g.id} onToggle={(e) => (e.currentTarget.open ? setOpenMeasure(g.id) : openMeasure === g.id && setOpenMeasure(null))} data-testid={`mgroup-${g.id}`}>
            <summary>
              {g.label} <span className="count">{taken ? `${taken} of ${infos.length} taken` : 'optional'}</span>
            </summary>
            <p className="sub">{g.note}</p>
            {fields}
          </details>
        );
      })}
      {mProblems.map((x) => (
        <p className="warn" key={x}>
          {x}
        </p>
      ))}
      {fitNotes.length > 0 && (
        <div className="fitnotes" data-testid="fit-notes">
          <h3>Pattern against the body</h3>
          {fitNotes.map((n) => (
            <p className={n.ok ? 'ok' : 'warn'} key={n.text}>
              {n.ok ? '✓ ' : ''}
              {n.text}
            </p>
          ))}
        </div>
      )}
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
              {i.group !== 'main' && <em> {i.patternUse}</em>}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
