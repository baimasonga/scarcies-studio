import { RefObject, useEffect, useMemo, useState } from 'react';
import { Project, projectGarment } from '../core/project';
import { Pattern } from '../core/pattern';
import { fmt } from '../core/measurements';
import { tiledSheets, plotterSheet, sheetToSvg, PRINT_INSTRUCTIONS, PatternMeta } from '../export/cutting';
import { buildPdf } from '../export/pdf';
import { techSheet } from '../export/techsheet';
import { canvasBlob, composeIllustration, fabricSwatch, illustrationPdf, sheetToCanvas } from '../export/browser';
import { saveBytes } from '../platform';
import type { FittingRoomHandle } from './FittingRoom';
import { BakedPiece } from '../render/texture';

interface Props {
  project: Project;
  pattern: Pattern;
  fitting: RefObject<FittingRoomHandle>;
  baked: Map<string, BakedPiece>;
  onNotice(text: string, kind?: 'info' | 'warn' | 'error'): void;
  /** a pattern or tech sheet was saved (the Learn panel ticks a step) */
  onExported?(what: 'pattern' | 'techsheet'): void;
  /** open the fabric and price calculator */
  onQuote?(): void;
  /** open Grade sizes */
  onGrade?(): void;
  /** open the cutting room */
  onCut?(): void;
}

const today = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'kaftan';

export function PrintDesk({ project, pattern, fitting, onNotice, onExported, onQuote, onGrade, onCut }: Props) {
  const meta: PatternMeta = { projectName: project.name, clientName: project.client.name, garment: projectGarment(project).name, draftVersion: pattern.draftVersion, date: today(), units: project.client.unit };
  const tiled = useMemo(() => tiledSheets(pattern, meta), [pattern, project.name, project.client.name]);
  const plotter = useMemo(() => plotterSheet(pattern, meta), [pattern, project.name, project.client.name]);
  const [coverUrl, setCoverUrl] = useState<string>('');
  const [techUrl, setTechUrl] = useState<string>('');
  const [illusUrl, setIllusUrl] = useState<string>('');
  const [busy, setBusy] = useState<string | null>(null);
  const unit = project.client.unit;
  const base = slug(project.name);

  useEffect(() => {
    sheetToCanvas(tiled.sheets[0], 2).then((c) => setCoverUrl(c.toDataURL('image/png')));
  }, [tiled]);
  useEffect(() => {
    (async () => {
      const sw = await fabricSwatch(project);
      const c = await sheetToCanvas(techSheet({ project, pattern, swatchJpeg: sw, date: today() }), 3);
      setTechUrl(c.toDataURL('image/png'));
    })();
  }, [project, pattern]);

  const run = async (label: string, fn: () => Promise<string | null>) => {
    setBusy(label);
    try {
      const name = await fn();
      if (name) {
        onNotice(`Exported ${name}`);
        if (/^tech/i.test(label)) onExported?.('techsheet');
        else if (/^(tiled|plotter|svg)/i.test(label)) onExported?.('pattern');
      }
    } catch (e) {
      onNotice(`${label} failed: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const illustration = (bg: 'transparent' | string) => {
    const room = fitting.current;
    if (!room) throw new Error('the fitting mirror is still loading; try again in a moment');
    const views = room.renderViews(1100, 1400);
    const stats = room.stats();
    return composeIllustration(views, {
      title: project.name,
      subtitle: `${project.client.name} · ${projectGarment(project).name}, length ${fmt(pattern.dimensions.length, unit)} · ${project.assets[project.fabric.assetId]?.name ?? ''} · ${stats?.phase === 'settled' ? 'simulated drape' : 'drape still settling'} · ${today()}`,
      background: bg,
    });
  };

  const techSheetNow = async () => techSheet({ project, pattern, swatchJpeg: await fabricSwatch(project), date: today() });

  return (
    <main className="printdesk">
      <section className="card">
        <h2>Cutting pattern</h2>
        <p className="sub">Actual-size pieces with sewing and cutting lines, grainlines, notches, names and cut quantities.</p>
        <div className="facts" data-testid="tile-facts">
          <div>
            Scale <b>1:1 (100%)</b>
          </div>
          <div>
            Units <b>mm</b> (display: {unit})
          </div>
          <div>
            Tiled A4 <b>{tiled.sheets.length - 1} pages</b> + cover ({tiled.grid.cols} × {tiled.grid.rows} grid, {tiled.grid.spec.overlap} mm overlap)
          </div>
          <div>
            Plotter sheet <b>{fmt(plotter.widthMm, unit)} × {fmt(plotter.heightMm, unit)}</b>
          </div>
        </div>
        <div className="instructions">
          {PRINT_INSTRUCTIONS.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
        {coverUrl && <img className="preview" src={coverUrl} alt="Cover page with calibration square and page map" />}
        <div className="row">
          <button disabled={!!busy} onClick={() => run('Tiled PDF', () => saveBytes(`${base}-pattern-A4.pdf`, buildPdf(tiled.sheets, { title: `${project.name} pattern (A4)` }), { name: 'PDF', extensions: ['pdf'] }, 'application/pdf'))}>
            Tiled A4 PDF
          </button>
          <button disabled={!!busy} onClick={() => run('Plotter PDF', () => saveBytes(`${base}-pattern-plotter.pdf`, buildPdf([plotter], { title: `${project.name} pattern (plotter)` }), { name: 'PDF', extensions: ['pdf'] }, 'application/pdf'))}>
            Plotter PDF (single sheet)
          </button>
          <button disabled={!!busy} onClick={() => run('SVG', () => saveBytes(`${base}-pattern.svg`, sheetToSvg(plotter, `${project.name} pattern`), { name: 'SVG', extensions: ['svg'] }, 'image/svg+xml'))}>
            SVG (1:1, mm)
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Dressed avatar illustration</h2>
        <p className="sub">Front, side and back of the simulated garment as it is now in the fitting room. Let the cloth settle first.</p>
        <button
          onClick={() => {
            const c = illustration('#ffffff');
            setIllusUrl(c.toDataURL('image/jpeg', 0.85));
          }}
        >
          Preview
        </button>
        {illusUrl && <img className="preview" src={illusUrl} alt="Illustration preview" />}
        <div className="row">
          <button disabled={!!busy} onClick={() => run('PNG', async () => saveBytes(`${base}-illustration.png`, await canvasBlob(illustration('transparent'), 'image/png'), { name: 'PNG', extensions: ['png'] }, 'image/png'))}>
            PNG (transparent)
          </button>
          <button disabled={!!busy} onClick={() => run('JPEG', async () => saveBytes(`${base}-illustration.jpg`, await canvasBlob(illustration('#ffffff'), 'image/jpeg'), { name: 'JPEG', extensions: ['jpg', 'jpeg'] }, 'image/jpeg'))}>
            JPEG (white)
          </button>
          <button disabled={!!busy} onClick={() => run('Illustration PDF', async () => saveBytes(`${base}-illustration.pdf`, illustrationPdf(illustration('transparent'), project.name), { name: 'PDF', extensions: ['pdf'] }, 'application/pdf'))}>
            PDF
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Technical sheet</h2>
        <p className="sub">Front and back flats with dimensions, fabric swatch, measurements and construction notes (A4 landscape).</p>
        {techUrl && <img className="preview" src={techUrl} alt="Technical sheet preview" />}
        <div className="row">
          <button disabled={!!busy} onClick={() => run('Tech sheet PDF', async () => saveBytes(`${base}-tech-sheet.pdf`, buildPdf([await techSheetNow()], { title: `${project.name} technical sheet` }), { name: 'PDF', extensions: ['pdf'] }, 'application/pdf'))}>
            PDF
          </button>
          <button disabled={!!busy} onClick={() => run('Tech sheet SVG', async () => saveBytes(`${base}-tech-sheet.svg`, sheetToSvg(await techSheetNow(), `${project.name} technical sheet`), { name: 'SVG', extensions: ['svg'] }, 'image/svg+xml'))}>
            SVG
          </button>
          <button disabled={!!busy} onClick={() => run('Tech sheet PNG', async () => saveBytes(`${base}-tech-sheet.png`, await canvasBlob(await sheetToCanvas(await techSheetNow(), 6), 'image/png'), { name: 'PNG', extensions: ['png'] }, 'image/png'))}>
            PNG
          </button>
        </div>
      </section>

      {onCut && (
        <section className="card">
          <h2>Cutting room</h2>
          <p className="sub">A marker that nests the pieces (one size or a run of sizes) to save cloth, the spread of layers, a cutting order and a ticket for each bundle.</p>
          <div className="row">
            <button onClick={onCut} data-testid="print-cut">
              Cutting room…
            </button>
          </div>
        </section>
      )}

      {onGrade && (
        <section className="card">
          <h2>Every size</h2>
          <p className="sub">This design graded into a size range (S to XXL or your own chart): the sizes nested on each piece at 1:1, a grade chart, and each size's own tiled pattern.</p>
          <div className="row">
            <button onClick={onGrade} data-testid="print-grade">
              Grade sizes…
            </button>
          </div>
        </section>
      )}

      {onQuote && (
        <section className="card">
          <h2>Cloth to buy and price</h2>
          <p className="sub">How many yards or metres of each cloth the pieces take at the bolt's width, laid open or folded, then trims, labour and margin to a price and deposit for the client.</p>
          <div className="row">
            <button onClick={onQuote} data-testid="print-quote">
              Fabric and price…
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
