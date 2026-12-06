// The workshop window: the job board (each order going through cutting,
// sewing, finishing and checking, given to an apprentice), the people, and
// the cloth and trims in stock. The rules are in core/production.ts.

import { useEffect, useState } from 'react';
import { ClientBook, money } from '../../core/clients';
import {
  JOB_STAGES,
  Job,
  JobStage,
  OP_KINDS,
  STAFF_ROLES,
  Staff,
  StockItem,
  StockUnit,
  Workshop,
  jobMinutes,
  jobProgress,
  lowStock,
  nextOp,
  stockFor,
  stockValue,
  workload,
} from '../../core/production';
import { newId, today } from '../../core/clients';

export type WorkshopTab = 'jobs' | 'staff' | 'stock';

interface Props {
  workshop: Workshop;
  book: ClientBook;
  onChange(w: Workshop): void;
  onMove(jobId: string, stage: JobStage): void;
  /** tick a step; its order in the client book follows a change of stage */
  onTick(jobId: string, opId: string, done: boolean, by?: string): void;
  onIssue(jobId: string): void;
  onNewJob(): void;
  canNewJob: boolean;
  onPrintJob(job: Job): void;
  onPrintList(): void;
  onBackup(): void;
  onRestore(): void;
  initialTab?: WorkshopTab;
  initialJob?: string;
  onClose(): void;
}

const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.round(min)} min`);
const daysTo = (due: string) => Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86400000);

function DueTag({ due }: { due?: string }) {
  if (!due) return null;
  const d = daysTo(due);
  return <span className={`ws-due${d < 0 ? ' late' : d <= 2 ? ' soon' : ''}`}>{d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'due today' : `due in ${d} day${d === 1 ? '' : 's'}`}</span>;
}

export function WorkshopWindow(props: Props) {
  const { workshop: w, book, onChange, onClose } = props;
  const [tab, setTab] = useState<WorkshopTab>(props.initialTab ?? 'jobs');
  const [openJob, setOpenJob] = useState<string | null>(props.initialJob ?? null);
  const [drag, setDrag] = useState<string | null>(null);
  const [showReady, setShowReady] = useState(true);
  const job = w.jobs.find((j) => j.id === openJob) ?? null;
  const staffName = (id?: string) => w.staff.find((s) => s.id === id)?.name;
  const active = w.staff.filter((s) => s.active);
  const low = lowStock(w);
  const setJob = (j: Job) => onChange({ ...w, jobs: w.jobs.map((x) => (x.id === j.id ? j : x)) });

  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), openJob ? setOpenJob(null) : onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose, openJob]);

  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib wsdlg" role="dialog" aria-label="Workshop" data-testid="workshop">
        <div className="lib-head">
          <h2>Workshop</h2>
          <div className="seg">
            {(['jobs', 'staff', 'stock'] as WorkshopTab[]).map((t) => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)} data-testid={`ws-tab-${t}`}>
                {t === 'jobs' ? `Job board (${w.jobs.filter((j) => j.stage !== 'ready').length})` : t === 'staff' ? `People (${active.length})` : `Stock${low.length ? ` · ${low.length} low` : ''}`}
              </button>
            ))}
          </div>
          <span className="spacer" />
          <button onClick={props.onBackup}>Back up…</button>
          <button onClick={props.onRestore}>Restore…</button>
          <button className="x" onClick={onClose} aria-label="Close the workshop">
            ×
          </button>
        </div>

        {tab === 'jobs' && (
          <div className="ws-jobs">
            <div className="ws-toolbar">
              <button className="primary" onClick={props.onNewJob} disabled={!props.canNewJob} data-testid="ws-new-job">
                Send this design to the workshop
              </button>
              <button onClick={props.onPrintList} data-testid="ws-print-list">
                Print today's job list
              </button>
              <label>
                <input type="checkbox" checked={showReady} onChange={(e) => setShowReady(e.target.checked)} /> Show ready
              </label>
              <span className="spacer" />
              {workload(w).map((x) => (
                <span key={x.staff.id} className="ws-load" title={`${x.jobs} jobs, ${hm(x.minutesLeft)} of work left`}>
                  {x.staff.name} <b>{hm(x.minutesLeft)}</b>
                </span>
              ))}
            </div>
            <div className="ws-board">
              {JOB_STAGES.filter((s) => showReady || s.id !== 'ready').map((st) => (
                <section
                  key={st.id}
                  className={`ws-col${drag ? ' dropping' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag) props.onMove(drag, st.id);
                    setDrag(null);
                  }}
                  data-testid={`ws-col-${st.id}`}
                >
                  <h3>
                    {st.label} <small>{w.jobs.filter((j) => j.stage === st.id).length}</small>
                  </h3>
                  {w.jobs
                    .filter((j) => j.stage === st.id)
                    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
                    .map((j) => {
                      const i = JOB_STAGES.findIndex((s) => s.id === j.stage);
                      return (
                        <article
                          key={j.id}
                          className={`ws-card${openJob === j.id ? ' on' : ''}`}
                          draggable
                          onDragStart={() => setDrag(j.id)}
                          onDragEnd={() => setDrag(null)}
                          onClick={() => setOpenJob(j.id)}
                          data-testid="ws-card"
                        >
                          <b>{j.title}</b>
                          <small>
                            {j.clientName} · {j.garment}
                          </small>
                          <div className="ws-bar">
                            <i style={{ width: `${Math.round(jobProgress(j) * 100)}%` }} />
                          </div>
                          <small className="ws-next">{nextOp(j)?.text ?? 'Every step done'}</small>
                          <div className="ws-cardfoot">
                            <span className="ws-who">{staffName(j.assignee) ?? 'Not given'}</span>
                            <DueTag due={j.due} />
                            <span className="spacer" />
                            <button className="mini" disabled={i <= 0} onClick={(e) => (e.stopPropagation(), props.onMove(j.id, JOB_STAGES[i - 1].id))} aria-label="Move back">
                              ‹
                            </button>
                            <button
                              className="mini"
                              disabled={i >= JOB_STAGES.length - 1}
                              onClick={(e) => (e.stopPropagation(), props.onMove(j.id, JOB_STAGES[i + 1].id))}
                              aria-label="Move on"
                              data-testid="ws-move-on"
                            >
                              ›
                            </button>
                          </div>
                        </article>
                      );
                    })}
                </section>
              ))}
            </div>
            {!w.jobs.length && (
              <p className="sub ws-empty">No jobs yet. Open a design and press "Send this design to the workshop": it becomes a job with its pieces, cloth and every sewing step in order.</p>
            )}
          </div>
        )}

        {tab === 'jobs' && job && (
          <aside className="ws-job" data-testid="ws-job">
            <div className="ws-jobhead">
              <h3>{job.title}</h3>
              <button className="x" onClick={() => setOpenJob(null)} aria-label="Close the job">
                ×
              </button>
            </div>
            <p className="sub">
              {job.clientName} · {job.garment} · <DueTag due={job.due} />
              {job.orderId ? ' · linked to the client book order' : ''}
            </p>
            <div className="ws-row">
              <label>
                Given to
                <select value={job.assignee ?? ''} onChange={(e) => setJob({ ...job, assignee: e.target.value || undefined })} data-testid="ws-assign">
                  <option value="">Nobody yet</option>
                  {active.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({STAFF_ROLES.find((r) => r.id === s.role)?.label.toLowerCase()})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Due
                <input type="date" value={job.due ?? ''} onChange={(e) => setJob({ ...job, due: e.target.value || undefined })} />
              </label>
            </div>
            <h4>
              Steps{' '}
              <small>
                {hm(jobMinutes(job))} of work, {Math.round(jobProgress(job) * 100)}% done
              </small>
            </h4>
            <ol className="ws-steps" data-testid="ws-steps">
              {job.ops.map((o) => (
                <li key={o.id} className={o.done ? 'done' : ''}>
                  <label>
                    <input type="checkbox" checked={!!o.done} onChange={(e) => props.onTick(job.id, o.id, e.target.checked, job.assignee)} />
                    <span className="ws-kind">{OP_KINDS.find((k) => k.id === o.kind)?.label}</span>
                    <span>
                      {o.garment ? <small>{o.garment}: </small> : null}
                      {o.text}
                    </span>
                  </label>
                  <small className="ws-min">{hm(o.minutes)}</small>
                  {o.done && (
                    <select value={o.by ?? ''} onChange={(e) => setJob({ ...job, ops: job.ops.map((x) => (x.id === o.id ? { ...x, by: e.target.value || undefined } : x)) })} aria-label="Done by">
                      <option value="">by…</option>
                      {active.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </li>
              ))}
            </ol>
            <h4>Cloth and trims</h4>
            <table className="grade-table ws-mat">
              <tbody>
                {job.materials.map((m) => {
                  const item = stockFor(w, m);
                  return (
                    <tr key={m.name}>
                      <td>{m.name}</td>
                      <td>{(m.needMm / 1000).toFixed(2)} m</td>
                      <td>{m.issuedMm ? `${(m.issuedMm / 1000).toFixed(2)} m taken` : item ? `${item.qty} ${item.unit} in stock` : 'not in stock'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="ws-row">
              <button onClick={() => props.onIssue(job.id)} disabled={!job.materials.some((m) => (m.issuedMm ?? 0) < m.needMm)} data-testid="ws-issue">
                Take from stock
              </button>
              <button onClick={() => props.onPrintJob(job)} data-testid="ws-print-job">
                Print the sewing order
              </button>
              <span className="spacer" />
              <button className="link danger" onClick={() => (onChange({ ...w, jobs: w.jobs.filter((x) => x.id !== job.id) }), setOpenJob(null))}>
                Remove job
              </button>
            </div>
            <textarea placeholder="Notes for the apprentice" value={job.notes ?? ''} onChange={(e) => setJob({ ...job, notes: e.target.value || undefined })} />
          </aside>
        )}

        {tab === 'staff' && <StaffTab w={w} onChange={onChange} />}
        {tab === 'stock' && <StockTab w={w} currency={book.currency} onChange={onChange} />}
      </div>
    </div>
  );
}

function StaffTab({ w, onChange }: { w: Workshop; onChange(w: Workshop): void }) {
  const [name, setName] = useState('');
  const set = (s: Staff) => onChange({ ...w, staff: w.staff.map((x) => (x.id === s.id ? s : x)) });
  const load = workload(w);
  const add = () => name.trim() && (onChange({ ...w, staff: [...w.staff, { id: newId('s'), name: name.trim(), role: 'apprentice', active: true }] }), setName(''));
  return (
    <div className="ws-pane">
      <div className="ws-toolbar">
        <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} data-testid="ws-staff-name" />
        <button className="primary" onClick={add} data-testid="ws-staff-add">
          Add person
        </button>
      </div>
      <table className="grade-table ws-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Role</th>
            <th>Phone</th>
            <th>Note</th>
            <th>Open jobs</th>
            <th>Work left</th>
            <th>Steps done</th>
            <th>Working here</th>
          </tr>
        </thead>
        <tbody>
          {w.staff.map((s) => {
            const l = load.find((x) => x.staff.id === s.id);
            const done = w.jobs.reduce((n, j) => n + j.ops.filter((o) => o.by === s.id && o.done).length, 0);
            return (
              <tr key={s.id} className={s.active ? '' : 'off'}>
                <td>
                  <input value={s.name} onChange={(e) => set({ ...s, name: e.target.value })} />
                </td>
                <td>
                  <select value={s.role} onChange={(e) => set({ ...s, role: e.target.value as Staff['role'] })}>
                    {STAFF_ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input value={s.phone ?? ''} onChange={(e) => set({ ...s, phone: e.target.value || undefined })} />
                </td>
                <td>
                  <input value={s.note ?? ''} placeholder="e.g. second year" onChange={(e) => set({ ...s, note: e.target.value || undefined })} />
                </td>
                <td>{l?.jobs ?? 0}</td>
                <td>{l ? hm(l.minutesLeft) : '-'}</td>
                <td>{done}</td>
                <td>
                  <input type="checkbox" checked={s.active} onChange={(e) => set({ ...s, active: e.target.checked })} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!w.staff.length && <p className="sub">Add the apprentices and tailors who work here, then give each job to one of them on the job board.</p>}
    </div>
  );
}

function StockTab({ w, currency, onChange }: { w: Workshop; currency: string; onChange(w: Workshop): void }) {
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const set = (s: StockItem) => onChange({ ...w, stock: w.stock.map((x) => (x.id === s.id ? s : x)) });
  const add = (kind: StockItem['kind']) =>
    onChange({
      ...w,
      stock: [
        ...w.stock,
        {
          id: newId('st'),
          kind,
          name: kind === 'fabric' ? 'New cloth' : kind === 'trim' ? 'New trim' : 'New notion',
          unit: kind === 'fabric' ? 'yd' : kind === 'trim' ? 'm' : 'piece',
          qty: 0,
          reorderAt: kind === 'fabric' ? 6 : 5,
        },
      ],
    });
  const receive = (s: StockItem, sign: 1 | -1) => {
    const q = Number(qtys[s.id]);
    if (!(q > 0)) return;
    const next = Math.max(0, Math.round((s.qty + sign * q) * 100) / 100);
    onChange({
      ...w,
      stock: w.stock.map((x) => (x.id === s.id ? { ...x, qty: next } : x)),
      moves: [...w.moves, { id: newId('mv'), itemId: s.id, date: today(), qty: next - s.qty, note: sign > 0 ? 'Received' : 'Used' }],
    });
    setQtys({ ...qtys, [s.id]: '' });
  };
  const used = (id: string) => w.moves.filter((m) => m.itemId === id && m.qty < 0).reduce((n, m) => n - m.qty, 0);
  return (
    <div className="ws-pane">
      <div className="ws-toolbar">
        <button className="primary" onClick={() => add('fabric')} data-testid="ws-stock-add">
          Add cloth
        </button>
        <button onClick={() => add('trim')}>Add trim</button>
        <button onClick={() => add('notion')}>Add notion</button>
        <span className="spacer" />
        <span>
          Stock worth <b>{money(stockValue(w), currency)}</b> at cost
        </span>
      </div>
      <table className="grade-table ws-table" data-testid="ws-stock">
        <thead>
          <tr>
            <th>Kind</th>
            <th>Name</th>
            <th>Colour</th>
            <th>In stock</th>
            <th>Unit</th>
            <th>Width cm</th>
            <th>Cost per unit</th>
            <th>Reorder at</th>
            <th>Used</th>
            <th>Receive or use</th>
          </tr>
        </thead>
        <tbody>
          {w.stock.map((s) => (
            <tr key={s.id} className={s.reorderAt && s.qty <= s.reorderAt ? 'low' : ''}>
              <td>{s.kind}</td>
              <td>
                <input value={s.name} onChange={(e) => set({ ...s, name: e.target.value })} data-testid="ws-stock-name" />
              </td>
              <td>
                <input value={s.colour ?? ''} onChange={(e) => set({ ...s, colour: e.target.value || undefined })} />
              </td>
              <td className="num">
                <b>{s.qty}</b>
              </td>
              <td>
                <select value={s.unit} onChange={(e) => set({ ...s, unit: e.target.value as StockUnit })}>
                  {(['m', 'yd', 'piece', 'spool'] as StockUnit[]).map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </td>
              <td>{s.kind === 'fabric' ? <input type="number" className="qnum" value={s.widthCm ?? ''} onChange={(e) => set({ ...s, widthCm: Number(e.target.value) || undefined })} /> : ''}</td>
              <td>
                <input type="number" className="qnum" value={s.cost ?? ''} onChange={(e) => set({ ...s, cost: Number(e.target.value) || undefined })} />
              </td>
              <td>
                <input type="number" className="qnum" value={s.reorderAt ?? ''} onChange={(e) => set({ ...s, reorderAt: Number(e.target.value) || undefined })} />
              </td>
              <td>{used(s.id) ? `${Math.round(used(s.id) * 100) / 100}` : ''}</td>
              <td className="ws-recv">
                <input type="number" className="qnum" min={0} value={qtys[s.id] ?? ''} placeholder="qty" onChange={(e) => setQtys({ ...qtys, [s.id]: e.target.value })} data-testid="ws-stock-qty" />
                <button onClick={() => receive(s, 1)} data-testid="ws-stock-in">
                  + In
                </button>
                <button onClick={() => receive(s, -1)}>− Out</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!w.stock.length && (
        <p className="sub">Add the cloth, trims and notions on the shelf. A job takes what it needs with "Take from stock", and anything at or under its reorder level shows here in red.</p>
      )}
    </div>
  );
}
