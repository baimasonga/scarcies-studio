// The workshop wired into the studio: jobs, people and stock kept on this
// computer, the Clients menu's workshop commands, the window and its prints.

import { ReactNode, useEffect, useRef, useState } from 'react';
import { Project } from '../../core/project';
import { ClientBook, today } from '../../core/clients';
import { EMPTY_WORKSHOP, Job, JobStage, Workshop, issueForJob, jobFromProject, lowStock, moveJob, tickJob, parseWorkshop, serializeWorkshop } from '../../core/production';
import { jobListSheets, sewingOrderSheets } from '../../export/production';
import { buildPdf } from '../../export/pdf';
import { openText, saveBytes } from '../../platform';
import type { Command } from '../commands';
import type { Notice } from './helpers';
import { WorkshopTab, WorkshopWindow } from './WorkshopWindow';

const KEY = 'scarcies-studio.workshop.v1';

function load(): Workshop {
  try {
    const t = localStorage.getItem(KEY);
    if (t) return parseWorkshop(t);
  } catch {
    /* unreadable: start empty */
  }
  return { ...EMPTY_WORKSHOP, staff: [], jobs: [], stock: [], moves: [] };
}

interface Args {
  project: Project;
  book: ClientBook;
  setBook: (b: ClientBook) => void;
  setNotice: (n: Notice | null) => void;
}

const slug = (s: string) =>
  s
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase() || 'job';

export function useWorkshop({ project, book, setBook, setNotice }: Args) {
  const [w, setW] = useState<Workshop>(load);
  const [open, setOpen] = useState<{ tab: WorkshopTab; job?: string } | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) return void (first.current = false);
    const t = setTimeout(() => {
      try {
        localStorage.setItem(KEY, serializeWorkshop(w));
      } catch (e) {
        setNotice({ kind: 'error', text: `The workshop could not be saved on this computer (${(e as Error).name}). Back it up to a file from the workshop window.` });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [w]);

  const pdf = { name: 'PDF', extensions: ['pdf'] };
  const newJob = () => {
    const job = jobFromProject(project, book);
    setW((x) => ({ ...x, jobs: [...x.jobs, job] }));
    setOpen({ tab: 'jobs', job: job.id });
    setNotice({ kind: 'info', text: `${job.title} is on the job board with ${job.ops.length} steps${job.orderId ? `, linked to ${job.clientName}'s order` : ''}.` });
  };
  const move = (jobId: string, stage: JobStage) => {
    const r = moveJob(w, book, jobId, stage);
    setW(r.workshop);
    if (r.book !== book) setBook(r.book);
  };
  const tick = (jobId: string, opId: string, done: boolean, by?: string) => {
    const r = tickJob(w, book, jobId, opId, done, by);
    setW(r.workshop);
    if (r.book !== book) setBook(r.book);
  };
  const issue = (jobId: string) => {
    const r = issueForJob(w, jobId);
    setW(r.workshop);
    setNotice(r.short.length ? { kind: 'warn', text: `Taken what there is. To buy: ${r.short.join('; ')}.` } : { kind: 'info', text: 'Cloth and trims taken from stock for the job.' });
  };
  const printJob = async (job: Job) => {
    try {
      const written = await saveBytes(
        `${slug(job.title)}-sewing-order.pdf`,
        buildPdf(sewingOrderSheets(job, w.staff, project.client.unit, today()), { title: `${job.title} sewing order` }),
        pdf,
        'application/pdf',
      );
      if (written) setNotice({ kind: 'info', text: `Exported ${written}` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Sewing order failed: ${(e as Error).message}` });
    }
  };
  const printList = async () => {
    const written = await saveBytes(`jobs-${today()}.pdf`, buildPdf(jobListSheets(w, today()), { title: 'Jobs in the workshop' }), pdf, 'application/pdf');
    if (written) setNotice({ kind: 'info', text: `Exported ${written}` });
  };
  const backup = async () => {
    const written = await saveBytes(`workshop-${today()}.json`, serializeWorkshop(w), { name: 'Workshop', extensions: ['json'] }, 'application/json');
    if (written) setNotice({ kind: 'info', text: `Backed up the workshop to ${written}` });
  };
  const restore = async () => {
    try {
      const f = await openText({ name: 'Workshop', extensions: ['json'] });
      if (!f) return;
      const next = parseWorkshop(f.text);
      setW(next);
      setNotice({ kind: 'info', text: `Restored ${next.jobs.length} jobs, ${next.staff.length} people and ${next.stock.length} stock items.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  };

  const low = lowStock(w).length;
  const commands: Command[] = [
    {
      id: 'clients.workshop',
      group: 'Clients',
      label: 'Workshop: job board…',
      keys: 'Ctrl+Shift+J',
      keywords: 'production jobs apprentice board kanban sewing order progress',
      hint: 'Every order in the workshop, who is on it, and how far it has got',
      run: () => setOpen({ tab: 'jobs' }),
    },
    {
      id: 'clients.newJob',
      group: 'Clients',
      label: 'Send this design to the workshop',
      keywords: 'job sewing order apprentice production',
      hint: 'A job with its pieces, cloth and every sewing step',
      run: newJob,
    },
    { id: 'clients.stock', group: 'Clients', label: low ? `Stock (${low} low)…` : 'Stock…', keywords: 'inventory fabric trims shelf store reorder', run: () => setOpen({ tab: 'stock' }) },
  ];

  const dialogs: ReactNode = open ? (
    <WorkshopWindow
      workshop={w}
      book={book}
      onChange={setW}
      onMove={move}
      onTick={tick}
      onIssue={issue}
      onNewJob={newJob}
      canNewJob
      onPrintJob={printJob}
      onPrintList={printList}
      onBackup={backup}
      onRestore={restore}
      initialTab={open.tab}
      initialJob={open.job}
      onClose={() => setOpen(null)}
      key={`${open.tab}|${open.job ?? ''}`}
    />
  ) : null;

  return { commands, dialogs, open: open !== null };
}
