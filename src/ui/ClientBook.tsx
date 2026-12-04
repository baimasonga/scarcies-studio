// Clients > Client book: everyone the workshop sews for, with their
// measurement card, contacts and orders (status, due date, price, payments).
// The book lives on this computer; the Clients menu backs it up to a file.

import { useEffect, useMemo, useState } from 'react';
import { Client, ClientBook as Book, ORDER_STATUSES, Order, OrderStatus, balance, clientBalance, dueOrders, isOpen, money, newClient, newOrder, paid, searchClients, today } from '../core/clients';
import { MEASUREMENT_GROUPS, MEASUREMENT_INFO, Measurements, Unit, fmt, isTaken } from '../core/measurements';
import { NumField } from './fields';

export type BookView = 'clients' | 'due';

interface Props {
  book: Book;
  onChange(book: Book): void;
  /** the open project's client, to copy measurements both ways and start an order from */
  current: { name: string; unit: Unit; measurements: Measurements; bookId?: string; project: string; garment: string };
  initialView?: BookView;
  initialClientId?: string;
  onUseClient(c: Client): void;
  onQuote(clientId: string, orderId?: string): void;
  onBackup(): void;
  onRestore(): void;
  onClose(): void;
}

const dueText = (days: number) => (days < 0 ? `${-days} day${days < -1 ? 's' : ''} late` : days === 0 ? 'due today' : days === 1 ? 'due tomorrow' : `in ${days} days`);

export function ClientBook({ book, onChange, current, initialView = 'clients', initialClientId, onUseClient, onQuote, onBackup, onRestore, onClose }: Props) {
  const [view, setView] = useState<BookView>(initialView);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(initialClientId ?? current.bookId ?? null);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const list = useMemo(() => searchClients(book, q), [book, q]);
  const due = useMemo(() => dueOrders(book), [book]);
  const client = book.clients.find((c) => c.id === sel) ?? null;
  const cur = book.currency;
  useEffect(() => setConfirmDelete(false), [sel]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose]);

  const edit = (id: string, fn: (c: Client) => Client) => onChange({ ...book, clients: book.clients.map((c) => (c.id === id ? { ...fn(structuredClone(c)), updatedAt: today() } : c)) });
  const editOrder = (cid: string, oid: string, fn: (o: Order) => Order) => edit(cid, (c) => ((c.orders = c.orders.map((o) => (o.id === oid ? fn(o) : o))), c));
  const add = (c: Client) => (onChange({ ...book, clients: [...book.clients, c] }), setSel(c.id), setView('clients'), setQ(''));

  const openOrders = (c: Client) => c.orders.filter(isOpen).length;
  const owed = book.clients.reduce((s, c) => s + clientBalance(c), 0);
  const linked = book.clients.find((c) => c.id === current.bookId);

  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib cbook" role="dialog" aria-label="Client book" data-testid="client-book">
        <div className="lib-head">
          <h2>Client book</h2>
          <div className="seg tabs" role="group" aria-label="Show">
            <button className={view === 'clients' ? 'on' : ''} onClick={() => setView('clients')} data-testid="cb-view-clients">
              Clients <small>{book.clients.length}</small>
            </button>
            <button className={view === 'due' ? 'on' : ''} onClick={() => setView('due')} data-testid="cb-view-due">
              Orders due <small>{due.length}</small>
            </button>
          </div>
          <input className="lib-search" placeholder="Search name, phone or order" value={q} onChange={(e) => (setQ(e.target.value), setView('clients'))} aria-label="Search clients" data-testid="cb-search" />
          <label className="cb-cur" title="The money sign on prices and quotes">
            Currency <input value={cur} onChange={(e) => onChange({ ...book, currency: e.target.value.slice(0, 6) })} aria-label="Currency" />
          </label>
          <button onClick={onBackup} title="Save the whole book to a file: keep a copy on a flash drive">
            Back up…
          </button>
          <button onClick={onRestore} title="Read a backup file back in. Clients already here are kept; the newer card wins.">
            Restore…
          </button>
          <button className="x" onClick={onClose} aria-label="Close client book">
            ×
          </button>
        </div>
        <div className="cbook-body">
          <nav className="cbook-list" aria-label="Clients">
            {!linked && (
              <button className="cb-new" onClick={() => add(newClient(current.name === 'New client' ? '' : current.name, current))} data-testid="cb-new-current" title="A new card with the name and measurements of the client in the open project">
                + Add {current.name && current.name !== 'New client' ? `"${current.name}"` : 'this project\'s client'}
              </button>
            )}
            <button className="cb-new" onClick={() => add(newClient(''))} data-testid="cb-new">
              + New blank client
            </button>
            {list.map((c) => {
              const bal = clientBalance(c);
              const n = openOrders(c);
              return (
                <button key={c.id} className={`cb-item ${c.id === sel && view === 'clients' ? 'on' : ''}`} onClick={() => (setSel(c.id), setView('clients'))} data-testid="cb-item">
                  <b>
                    {c.name}
                    {c.id === current.bookId && <em className="cb-tag">this project</em>}
                  </b>
                  <small>
                    {c.phone || 'no phone'}
                    {n > 0 && ` · ${n} order${n > 1 ? 's' : ''}`}
                  </small>
                  {bal > 0 && <small className="cb-owed">owes {money(bal, cur)}</small>}
                </button>
              );
            })}
            {list.length === 0 && <p className="sub">{book.clients.length ? 'Nobody matches.' : 'No clients yet. Add the client in the open project, or a new one.'}</p>}
            <p className="sub cb-foot">
              {owed > 0 ? `Owed to the workshop: ${money(owed, cur)}. ` : ''}Kept on this computer only. Back it up to a file now and then.
            </p>
          </nav>
          <section className="cbook-main">
            {view === 'due' ? (
              <DueList due={due} currency={cur} onOpen={(cid, oid) => (setSel(cid), setOpenOrder(oid), setView('clients'))} />
            ) : !client ? (
              <div className="cb-empty">
                <p>Pick a client on the left, or add one.</p>
                <p className="sub">Each card keeps the client's measurement book, how to reach them and every order: what it is, when it is due, the price and what they have paid.</p>
              </div>
            ) : (
              <div className="cb-card" data-testid="cb-card">
                <div className="cb-grid">
                  <Text label="Name" value={client.name} onChange={(v) => edit(client.id, (c) => ((c.name = v), c))} testId="cb-name" />
                  <Text label="Phone" value={client.phone} onChange={(v) => edit(client.id, (c) => ((c.phone = v || undefined), c))} testId="cb-phone" />
                  <Text label="Other contact" value={client.other} placeholder="email, or a relative's phone" onChange={(v) => edit(client.id, (c) => ((c.other = v || undefined), c))} />
                  <Text label="Address" value={client.address} onChange={(v) => edit(client.id, (c) => ((c.address = v || undefined), c))} />
                </div>
                <label className="field cb-notes">
                  <span className="field-label">Notes</span>
                  <textarea value={client.notes ?? ''} placeholder="Likes a loose fit; prefers short sleeves; church on Sundays…" onChange={(e) => edit(client.id, (c) => ((c.notes = e.target.value || undefined), c))} rows={2} />
                </label>

                <div className="cb-row">
                  <h3>Measurements</h3>
                  <span className="sub">{client.measuredAt ? `taken ${client.measuredAt}` : 'not taken yet'}</span>
                  <span className="spacer" />
                  <div className="seg" role="group" aria-label="Units">
                    {(['cm', 'in'] as Unit[]).map((u) => (
                      <button key={u} className={client.unit === u ? 'on' : ''} onClick={() => edit(client.id, (c) => ((c.unit = u), c))}>
                        {u}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => edit(client.id, (c) => ((c.measurements = { ...current.measurements }), (c.unit = current.unit), (c.measuredAt = today()), c))} title="Copy the measurements in the open project onto this card" data-testid="cb-take">
                    Copy from the open project
                  </button>
                  <button className="primary" onClick={() => onUseClient(client)} title="Draft the open project on this client: their name and measurements go into it" data-testid="cb-use">
                    Use in the open project
                  </button>
                </div>
                <MeasureCard client={client} onSet={(key, mm) => edit(client.id, (c) => (mm > 0 ? (c.measurements[key] = mm) : delete c.measurements[key], (c.measuredAt = today()), c))} />

                <div className="cb-row">
                  <h3>Orders</h3>
                  <span className="sub">{client.orders.length ? `${money(clientBalance(client), cur)} still to pay` : 'none yet'}</span>
                  <span className="spacer" />
                  <button
                    onClick={() => {
                      const o = { ...newOrder(current.project), garment: current.garment, project: current.project };
                      edit(client.id, (c) => ((c.orders = [o, ...c.orders]), c));
                      setOpenOrder(o.id);
                    }}
                    data-testid="cb-add-order"
                  >
                    + Order for the open project
                  </button>
                  <button
                    onClick={() => {
                      const o = newOrder('');
                      edit(client.id, (c) => ((c.orders = [o, ...c.orders]), c));
                      setOpenOrder(o.id);
                    }}
                  >
                    + Other order
                  </button>
                </div>
                {client.orders.map((o) => (
                  <OrderRow
                    key={o.id}
                    order={o}
                    currency={cur}
                    open={openOrder === o.id}
                    onToggle={() => setOpenOrder(openOrder === o.id ? null : o.id)}
                    onChange={(fn) => editOrder(client.id, o.id, fn)}
                    onDelete={() => edit(client.id, (c) => ((c.orders = c.orders.filter((x) => x.id !== o.id)), c))}
                    onQuote={() => onQuote(client.id, o.id)}
                  />
                ))}

                <div className="cb-row cb-danger">
                  <span className="sub">Added {client.createdAt} · changed {client.updatedAt}</span>
                  <span className="spacer" />
                  {confirmDelete ? (
                    <>
                      <span className="warn">Delete {client.name} and every order? This cannot be undone.</span>
                      <button onClick={() => setConfirmDelete(false)}>Keep</button>
                      <button className="danger" onClick={() => (onChange({ ...book, clients: book.clients.filter((c) => c.id !== client.id) }), setSel(null))} data-testid="cb-delete-yes">
                        Delete
                      </button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDelete(true)} data-testid="cb-delete">
                      Delete client…
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Text({ label, value, onChange, placeholder, testId }: { label: string; value?: string; onChange(v: string): void; placeholder?: string; testId?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
    </label>
  );
}

function MeasureCard({ client, onSet }: { client: Client; onSet(key: keyof Measurements, mm: number): void }) {
  const [more, setMore] = useState(false);
  const m = client.measurements;
  const taken = MEASUREMENT_INFO.filter((i) => i.group !== 'main' && isTaken(m, i.key)).length;
  return (
    <div className="cb-measure">
      <div className="cb-mgrid">
        {MEASUREMENT_INFO.filter((i) => i.group === 'main' || more || isTaken(m, i.key)).map((i) => (
          <NumField key={i.key} label={i.book} mm={m[i.key] ?? 0} unit={client.unit} min={i.min} max={i.max} optional={i.group !== 'main'} estimate={i.estimate?.(m)} help={i.how} testId={`cb-m-${i.key}`} onChange={(mm) => onSet(i.key, mm)} />
        ))}
      </div>
      <button className="link" onClick={() => setMore(!more)}>
        {more ? 'Show only those taken' : `All ${MEASUREMENT_INFO.length} measurements (${MEASUREMENT_GROUPS.length - 1} optional groups${taken ? `, ${taken} taken` : ''})`}
      </button>
    </div>
  );
}

function OrderRow({ order: o, currency, open, onToggle, onChange, onDelete, onQuote }: { order: Order; currency: string; open: boolean; onToggle(): void; onChange(fn: (o: Order) => Order): void; onDelete(): void; onQuote(): void }) {
  const [pay, setPay] = useState('');
  const bal = balance(o);
  const days = o.due && isOpen(o) ? Math.round((Date.parse(`${o.due}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86400000) : null;
  const set = <K extends keyof Order>(k: K, v: Order[K]) => onChange((x) => ({ ...x, [k]: v }));
  return (
    <div className={`cb-order ${open ? 'open' : ''} ${isOpen(o) ? '' : 'closed'}`} data-testid="cb-order">
      <div className="cb-order-head">
        <button className="link cb-order-title" onClick={onToggle} aria-expanded={open}>
          {open ? '▾' : '▸'} {o.title || 'Order'}
        </button>
        <select value={o.status} onChange={(e) => set('status', e.target.value as OrderStatus)} aria-label="Order status" data-testid="cb-order-status">
          {ORDER_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <span className={`cb-due ${days !== null && days < 0 ? 'late' : days !== null && days <= 2 ? 'soon' : ''}`}>{o.due ? `${o.due}${days !== null ? ` · ${dueText(days)}` : ''}` : 'no date'}</span>
        <span className="cb-money">
          {money(o.price, currency)}
          {o.status !== 'cancelled' && <small className={bal > 0 ? 'cb-owed' : 'ok'}>{bal > 0 ? `owes ${money(bal, currency)}` : o.price > 0 ? 'paid' : ''}</small>}
        </span>
      </div>
      {open && (
        <div className="cb-order-body">
          <div className="cb-grid">
            <Text label="What it is" value={o.title} onChange={(v) => set('title', v)} testId="cb-order-title" />
            <Text label="Cloth" value={o.fabric} placeholder="client brings 6 yd Ankara" onChange={(v) => set('fabric', v || undefined)} />
            <label className="field">
              <span className="field-label">Taken on</span>
              <input type="date" value={o.date} onChange={(e) => set('date', e.target.value || today())} />
            </label>
            <label className="field">
              <span className="field-label">Due for</span>
              <input type="date" value={o.due ?? ''} onChange={(e) => set('due', e.target.value || undefined)} data-testid="cb-order-due" />
            </label>
            <label className="field">
              <span className="field-label">Price ({currency})</span>
              <input type="number" min={0} value={o.price || ''} onChange={(e) => set('price', Math.max(0, Number(e.target.value) || 0))} data-testid="cb-order-price" />
            </label>
            <div className="field">
              <span className="field-label">Paid {money(paid(o), currency)}</span>
              <span className="cb-pay">
                <input type="number" min={0} placeholder="amount" value={pay} onChange={(e) => setPay(e.target.value)} aria-label="Payment amount" data-testid="cb-pay-amount" />
                <button
                  disabled={!(Number(pay) > 0)}
                  onClick={() => (onChange((x) => ({ ...x, payments: [...x.payments, { date: today(), amount: Number(pay) }] })), setPay(''))}
                  data-testid="cb-pay-add"
                >
                  Add payment
                </button>
              </span>
            </div>
          </div>
          {o.payments.length > 0 && (
            <ul className="cb-payments">
              {o.payments.map((p, i) => (
                <li key={i}>
                  {p.date}: {money(p.amount, currency)}
                  {p.note ? ` (${p.note})` : ''}
                  <button className="x" aria-label="Remove payment" onClick={() => onChange((x) => ({ ...x, payments: x.payments.filter((_, j) => j !== i) }))}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {o.garment && (
            <p className="sub">
              Designed as {o.garment}
              {o.project ? ` in "${o.project}"` : ''}.
            </p>
          )}
          {o.quote && o.quote.length > 0 && (
            <details className="cb-quote">
              <summary>Quote</summary>
              <ul>
                {o.quote.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </details>
          )}
          <label className="field cb-notes">
            <span className="field-label">Notes</span>
            <textarea rows={2} value={o.notes ?? ''} placeholder="Embroidery thread colour, fitting dates…" onChange={(e) => set('notes', e.target.value || undefined)} />
          </label>
          <div className="cb-row">
            <button onClick={onQuote} title="Work out the cloth to buy and a price, for the open project" data-testid="cb-order-quote">
              Fabric and price…
            </button>
            <span className="spacer" />
            <button onClick={onDelete}>Remove order</button>
          </div>
        </div>
      )}
    </div>
  );
}

function DueList({ due, currency, onOpen }: { due: ReturnType<typeof dueOrders>; currency: string; onOpen(clientId: string, orderId: string): void }) {
  if (!due.length) return <p className="cb-empty sub">No open orders with a due date. Give an order a "Due for" date and it shows here, soonest first.</p>;
  return (
    <table className="cb-due-table" data-testid="cb-due">
      <thead>
        <tr>
          <th>Due</th>
          <th>Client</th>
          <th>Order</th>
          <th>Stage</th>
          <th className="num">Still to pay</th>
        </tr>
      </thead>
      <tbody>
        {due.map(({ client, order, days }) => (
          <tr key={order.id} className={days < 0 ? 'late' : days <= 2 ? 'soon' : ''} onClick={() => onOpen(client.id, order.id)}>
            <td>
              {order.due} <small>{dueText(days)}</small>
            </td>
            <td>
              {client.name}
              {client.phone && <small> {client.phone}</small>}
            </td>
            <td>{order.title}</td>
            <td>{ORDER_STATUSES.find((s) => s.id === order.status)?.label}</td>
            <td className="num">{money(balance(order), currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One line for a client's measurements, e.g. in a notice. */
export const measureSummary = (c: Client) => `${fmt(c.measurements.chest, c.unit)} chest, ${fmt(c.measurements.waist, c.unit)} waist, ${fmt(c.measurements.hip, c.unit)} hip`;
