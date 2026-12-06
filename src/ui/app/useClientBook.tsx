// The client book and the fabric and price calculator, wired into the studio:
// their state (kept on this computer), the Clients menu's commands, and the
// two dialogs. App only spreads the commands and renders `dialogs`.

import { ReactNode, useEffect, useRef, useState } from 'react';
import { Project, projectGarment, wornGarments } from '../../core/project';
import { Client, ClientBook as Book, Order, mergeBooks, money, newClient, newOrder, parseBook, serializeBook, today } from '../../core/clients';
import { ShopRates, quoteText } from '../../core/quote';
import type { Command } from '../commands';
import type { Notice } from './helpers';
import { ClientBook, BookView, measureSummary } from '../ClientBook';
import { QuoteDialog, QuoteResult } from '../QuoteDialog';
import { loadBook, loadRates, storeBook, storeRates } from './clientStore';
import { quoteSheet } from '../../export/quotePdf';
import { buildPdf } from '../../export/pdf';
import { openText, saveBytes } from '../../platform';

interface Args {
  project: Project;
  update: (fn: (p: Project) => Project, label?: string, key?: string) => void;
  setNotice: (n: Notice | null) => void;
}

export function useClientBook({ project, update, setNotice }: Args) {
  const [book, setBook] = useState<Book>(loadBook);
  const [rates, setRatesState] = useState<ShopRates>(loadRates);
  const [bookOpen, setBookOpen] = useState<{ view: BookView; clientId?: string } | null>(null);
  const [quoteFor, setQuoteFor] = useState<{ clientId?: string; orderId?: string } | null>(null);
  const first = useRef(true);

  // the book is written to this computer shortly after each change
  useEffect(() => {
    if (first.current) return void (first.current = false);
    const t = setTimeout(() => {
      const err = storeBook(book);
      if (err) setNotice({ kind: 'error', text: err });
    }, 300);
    return () => clearTimeout(t);
  }, [book]);
  const setRates = (r: ShopRates) => (setRatesState(r), storeRates(r));

  const linked = book.clients.find((c) => c.id === project.client.bookId);
  const garmentName = wornGarments(project).length > 1 ? `${projectGarment(project).name} ensemble` : projectGarment(project).name;

  const useClient = (c: Client) => {
    update((p) => ((p.client = { name: c.name, unit: c.unit, measurements: { ...c.measurements }, bookId: c.id }), p), `Client: ${c.name}`);
    setBookOpen(null);
    setNotice({ kind: 'info', text: `Drafting for ${c.name} (${measureSummary(c)}). Changes to the measurements here can go back to the card with Clients > Save measurements to the client book.` });
  };

  /** Put the open project's client on their card (making one when there is none), and link the project to it. */
  const saveToBook = () => {
    const pc = project.client;
    const existing = book.clients.find((c) => c.id === pc.bookId) ?? book.clients.find((c) => c.name.trim().toLowerCase() === pc.name.trim().toLowerCase() && pc.name !== 'New client');
    let id: string;
    if (existing) {
      id = existing.id;
      setBook((b) => ({ ...b, clients: b.clients.map((c) => (c.id === id ? { ...c, name: pc.name, unit: pc.unit, measurements: { ...pc.measurements }, measuredAt: today(), updatedAt: today() } : c)) }));
      setNotice({ kind: 'info', text: `Saved ${pc.name}'s measurements to their card in the client book.`, action: { label: 'Open card', run: () => setBookOpen({ view: 'clients', clientId: id }) } });
    } else {
      const c = newClient(pc.name, pc);
      id = c.id;
      setBook((b) => ({ ...b, clients: [...b.clients, c] }));
      setNotice({ kind: 'info', text: `${c.name} added to the client book with these measurements.`, action: { label: 'Open card', run: () => setBookOpen({ view: 'clients', clientId: id }) } });
    }
    if (pc.bookId !== id) update((p) => ((p.client.bookId = id), p), 'Linked to the client book');
    return id;
  };

  const backup = async () => {
    try {
      const written = await saveBytes(`Client book ${today()}.scarcies-clients`, serializeBook(book), { name: 'Scarcies client book', extensions: ['scarcies-clients', 'json'] }, 'application/json');
      if (written) setNotice({ kind: 'info', text: `Backed up ${book.clients.length} client${book.clients.length === 1 ? '' : 's'} to ${written}. Keep a copy off this computer too.` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Back-up failed: ${(e as Error).message}` });
    }
  };

  const restore = async () => {
    try {
      const f = await openText({ name: 'Scarcies client book', extensions: ['scarcies-clients', 'json'] });
      if (!f) return;
      const { book: merged, added, updated } = mergeBooks(book, parseBook(f.text));
      setBook(merged);
      setNotice({ kind: 'info', text: `Read ${f.name}: ${added} client${added === 1 ? '' : 's'} added, ${updated} updated to the newer card. Nobody was removed.` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Could not read that client book: ${(e as Error).message}` });
    }
  };

  const quoteClient = () => (quoteFor?.clientId ? book.clients.find((c) => c.id === quoteFor.clientId) : linked);
  const quoteOrder = (): Order | undefined => quoteClient()?.orders.find((o) => o.id === quoteFor?.orderId);

  const saveQuote = (r: QuoteResult) => {
    const lines = quoteText(r.quote, book.currency, r.labourNote);
    const cid = quoteClient()?.id ?? saveToBook();
    const oid = quoteFor?.orderId;
    setBook((b) => ({
      ...b,
      clients: b.clients.map((c) => {
        if (c.id !== cid) return c;
        const at = c.orders.findIndex((o) => o.id === oid);
        const base = at >= 0 ? c.orders[at] : { ...newOrder(project.name), garment: garmentName, project: project.name };
        const o: Order = { ...base, price: r.quote.total, quote: lines, fabric: base.fabric ?? r.fabricText };
        return { ...c, updatedAt: today(), orders: at >= 0 ? c.orders.map((x, i) => (i === at ? o : x)) : [o, ...c.orders] };
      }),
    }));
    setQuoteFor(null);
    setNotice({ kind: 'info', text: `Price ${money(r.quote.total, book.currency)} (deposit ${money(r.quote.deposit, book.currency)}) put on ${oid ? 'the order' : 'a new order'} in the client book.`, action: { label: 'Open card', run: () => setBookOpen({ view: 'clients', clientId: cid }) } });
  };

  const quotePdf = async (r: QuoteResult) => {
    const c = quoteClient();
    const sheet = quoteSheet({
      shopName: rates.shopName,
      shopContact: rates.shopContact,
      clientName: c?.name ?? project.client.name,
      clientPhone: c?.phone,
      title: quoteOrder()?.title || project.name,
      garment: garmentName,
      date: today(),
      currency: book.currency,
      quote: r.quote,
      labourNote: r.labourNote,
      fabrics: r.fabrics.map((n) => ({ name: n.group.name, garment: n.group.garment, yards: n.buy.yards, metres: n.buy.metres, widthMm: n.choice.widthMm, supplied: n.choice.supplied, layout: n.layout })),
    });
    try {
      const name = `${(c?.name ?? project.client.name).replace(/[^\w\- ,]+/g, '').trim() || 'client'} - quote ${today()}.pdf`;
      const written = await saveBytes(name, buildPdf([sheet], { title: `Quote for ${c?.name ?? project.client.name}` }), { name: 'PDF', extensions: ['pdf'] }, 'application/pdf');
      if (written) setNotice({ kind: 'info', text: `Saved the quote ${written}` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Quote PDF failed: ${(e as Error).message}` });
    }
  };

  const commands: Command[] = [
    { id: 'clients.book', group: 'Clients', label: 'Client book…', keys: 'Ctrl+Shift+B', keywords: 'customer contacts phone orders measurements card', hint: 'Every client, their measurements, contacts and orders', run: () => setBookOpen({ view: 'clients' }) },
    { id: 'clients.due', group: 'Clients', label: 'Orders due…', keywords: 'deadline collection late ready', run: () => setBookOpen({ view: 'due' }) },
    { id: 'clients.save', group: 'Clients', label: linked ? `Save measurements to ${linked.name}'s card` : 'Save this client to the client book', keywords: 'store customer measurements card', run: saveToBook },
    { id: 'clients.quote', group: 'Clients', label: 'Fabric and price…', keys: 'Ctrl+Shift+Q', keywords: 'yardage yards metres how much cloth buy cost quote estimate invoice labour', hint: 'Cloth to buy at the bolt width, and a price for the client', run: () => setQuoteFor({}) },
    { id: 'clients.backup', group: 'Clients', label: 'Back up the client book…', keywords: 'export save file flash', run: backup },
    { id: 'clients.restore', group: 'Clients', label: 'Restore the client book…', keywords: 'import open file', run: restore },
  ];

  const dialogs: ReactNode = (
    <>
      {bookOpen && (
        <ClientBook
          book={book}
          onChange={setBook}
          current={{ ...project.client, project: project.name, garment: garmentName }}
          initialView={bookOpen.view}
          initialClientId={bookOpen.clientId}
          onUseClient={useClient}
          onQuote={(clientId, orderId) => (setBookOpen(null), setQuoteFor({ clientId, orderId }))}
          onBackup={backup}
          onRestore={restore}
          onClose={() => setBookOpen(null)}
        />
      )}
      {quoteFor && (
        <QuoteDialog
          project={project}
          unit={project.client.unit}
          currency={book.currency}
          rates={rates}
          onRates={setRates}
          clientName={quoteClient()?.name ?? project.client.name}
          orderTitle={quoteOrder()?.title}
          onSaveToOrder={saveQuote}
          onPdf={quotePdf}
          onClose={() => setQuoteFor(null)}
        />
      )}
    </>
  );

  return { book, setBook, linked, commands, dialogs, open: bookOpen !== null || quoteFor !== null, saveToBook, openBook: () => setBookOpen({ view: 'clients' }), openQuote: () => setQuoteFor({}) };
}
