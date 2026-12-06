// The cutting room wired into the studio: the Garment > Cutting room command,
// the window, and its prints.

import { ReactNode, useState } from 'react';
import { Project } from '../../core/project';
import { buildPdf } from '../../export/pdf';
import { sheetToSvg } from '../../export/cutting';
import { MarkerMeta, cuttingOrderSheet, markerSheet, ticketSheets } from '../../export/marker';
import { saveBytes } from '../../platform';
import type { Command } from '../commands';
import type { Notice } from './helpers';
import { CutJob, CuttingRoom } from './CuttingRoom';
import { loadCharts } from './sizeCharts';

const today = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) =>
  s
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase() || 'pattern';

export function useCuttingRoom({ project, setNotice }: { project: Project; setNotice: (n: Notice | null) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const print = async (kind: 'marker' | 'marker-svg' | 'order' | 'tickets' | 'all', job: CutJob) => {
    setBusy(kind);
    try {
      const meta: MarkerMeta = { projectName: project.name, forWhom: `For ${project.client.name}`, cloth: job.group.name, date: today() };
      const name = `${slug(project.name)}-${slug(job.group.name)}`;
      const pdf = { name: 'PDF', extensions: ['pdf'] };
      let written: string | null = null;
      if (kind === 'marker') written = await saveBytes(`${name}-marker.pdf`, buildPdf([markerSheet(job.marker, meta)], { title: `${project.name} marker` }), pdf, 'application/pdf');
      else if (kind === 'marker-svg')
        written = await saveBytes(`${name}-marker.svg`, sheetToSvg(markerSheet(job.marker, meta), `${project.name} marker`), { name: 'SVG', extensions: ['svg'] }, 'image/svg+xml');
      else if (kind === 'order')
        written = await saveBytes(`${name}-cutting-order.pdf`, buildPdf([cuttingOrderSheet(job.marker, meta)], { title: `${project.name} cutting order` }), pdf, 'application/pdf');
      else if (kind === 'tickets') written = await saveBytes(`${name}-tickets.pdf`, buildPdf(ticketSheets(job.marker, meta), { title: `${project.name} cutting tickets` }), pdf, 'application/pdf');
      else
        written = await saveBytes(
          `${name}-cutting-order.pdf`,
          buildPdf([cuttingOrderSheet(job.marker, meta), ...ticketSheets(job.marker, meta)], { title: `${project.name} cutting order and tickets` }),
          pdf,
          'application/pdf',
        );
      if (written) setNotice({ kind: 'info', text: `Exported ${written}` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Printing from the cutting room failed: ${(e as Error).message}` });
    } finally {
      setBusy(null);
    }
  };

  const commands: Command[] = [
    {
      id: 'garment.cut',
      group: 'Garment',
      label: 'Cutting room…',
      keys: 'Ctrl+Shift+M',
      keywords: 'marker lay plan nest spread plies layers bundle ticket cut order save fabric',
      hint: 'Lay a marker to save cloth, spread layers, print cutting tickets',
      run: () => setOpen(true),
    },
  ];

  const dialogs: ReactNode = open ? <CuttingRoom project={project} charts={loadCharts()} onPrint={print} busy={busy} onClose={() => setOpen(false)} /> : null;
  return { commands, dialogs, open, openCut: () => setOpen(true) };
}
