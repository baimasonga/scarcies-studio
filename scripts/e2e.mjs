// End-to-end checks from the brief, run against the built web bundle in
// headless Chromium with every non-local request blocked.
//   npm run build && npm run e2e
// Results are written to test-output/e2e-report.json and screenshots to test-output/.

import { createRequire } from 'module';
import { spawn } from 'child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const OUT = 'test-output';
mkdirSync(OUT, { recursive: true });
const PORT = 4173;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32' });
await new Promise((r) => setTimeout(r, 2500));

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`);
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// service workers are blocked here so every request goes through the network check below;
// the offline copy is checked in its own context at the end
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true, serviceWorkers: 'block' });
const external = [];
await context.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith(`http://localhost:${PORT}`) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
  external.push(url);
  return route.abort();
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// leaving the page with unsaved work shows the browser's leave prompt: accept it (the e2e reload)
const leavePrompts = [];
page.on('dialog', (d) => (leavePrompts.push(d.type()), d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
const consoleLines = [];
page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`.slice(0, 300)));

const H = (fn, arg) => page.evaluate(fn, arg);
// File > New: pick a template, outfit:<id> or block:<id> from the New gallery
async function newFrom(value) {
  await page.click('[data-testid=menu-file]');
  await page.click('[data-testid="cmd-file.new"]');
  if (value.startsWith('outfit:')) await page.click('[data-testid=new-tab-outfits]');
  if (value.startsWith('block:')) await page.click('[data-testid=new-tab-blocks]');
  await page.click(`[data-testid="new-${value}"]`);
  await skipSave();
}
// starting another project over unsaved work asks "Save changes?" first: answer Don't save
async function skipSave() {
  await page.waitForTimeout(150);
  if (await page.locator('[data-testid=save-changes]').count()) await page.click('[data-testid=save-changes-discard]');
}
// slow CI machines render WebGL in software and share the CPU with the solver
const ENSEMBLE_GAP = 6.5;
const SETTLE_TIMEOUT = Number(process.env.E2E_SETTLE_TIMEOUT_MS ?? 240000);
async function waitSettled(prevGen = Infinity, timeoutMs = SETTLE_TIMEOUT) {
  const t0 = Date.now();
  let lastLog = t0;
  // wait for a new drape (its generation goes up) when prevGen is given, then for 'settled'.
  // (Watching for the sim time to drop missed a restart that happened before the
  // previous drape's time was read.)
  let restarted = prevGen === Infinity;
  while (Date.now() - t0 < timeoutMs) {
    const s = await H(() => window.__scarcies?.simStats());
    if (Date.now() - lastLog > 15000) {
      lastLog = Date.now();
      const status = await H(() => document.querySelector('[data-testid=sim-status]')?.textContent ?? '(no status)');
      console.log(`  waiting for settle: ${Math.round((Date.now() - t0) / 1000)} s, sim time ${s?.time?.toFixed(2) ?? 'none'}, phase ${s?.phase}, gen ${s?.generation}, status: ${status}`);
    }
    if (s) {
      if (!restarted && s.generation > prevGen) restarted = true;
      if (restarted && s.phase === 'settled') return s;
    }
    await page.waitForTimeout(300);
  }
  throw new Error('simulation did not settle in time');
}
/** the current drape's generation, to wait for the next one (name kept from when it was the sim time) */
const simTime = async () => (await H(() => window.__scarcies.simStats()))?.generation ?? -1;

/** Garment metrics from the live simulation. */
async function garmentMetrics(chestY) {
  return H((chestY) => {
    const g = window.__scarcies.garment();
    const P = g.positions;
    let minY = Infinity;
    let minX = Infinity, maxX = -Infinity;
    let hemMinX = Infinity, hemMaxX = -Infinity;
    const n = P.length / 3;
    for (let i = 0; i < n; i++) minY = Math.min(minY, P[3 * i + 1]);
    const front = g.pieces.find((p) => p.id === 'front');
    const back = g.pieces.find((p) => p.id === 'back');
    let girthPts = [];
    for (const pc of [front, back])
      for (let i = pc.start; i < pc.start + pc.count; i++) {
        const y = P[3 * i + 1];
        if (Math.abs(y - chestY) < 25) {
          minX = Math.min(minX, P[3 * i]);
          maxX = Math.max(maxX, P[3 * i]);
          girthPts.push([P[3 * i], P[3 * i + 2]]);
        }
        if (y < minY + 40) {
          hemMinX = Math.min(hemMinX, P[3 * i]);
          hemMaxX = Math.max(hemMaxX, P[3 * i]);
        }
      }
    // sleeve droop: mean Y of sleeve vertices
    const sl = g.pieces.find((p) => p.id === 'sleeve#R');
    let sy = 0;
    for (let i = sl.start; i < sl.start + sl.count; i++) sy += P[3 * i + 1];
    let zmin = Infinity, zmax = -Infinity;
    for (const [, z] of girthPts) { zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
    return { minY, chestWidth: maxX - minX, chestDepth: zmax - zmin, hemWidth: hemMaxX - hemMinX, sleeveMeanY: sy / sl.count };
  }, chestY);
}

/** Front render pixels (RGBA) at a fixed size, plus corner alpha. */
async function frontPixels() {
  return H(async () => {
    const v = window.__scarcies.renderViews(600, 900);
    const img = new Image();
    img.src = v.front;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return { data: Array.from(ctx.getImageData(0, 0, c.width, c.height).data), w: c.width, h: c.height };
  });
}

/** Centroid of pixels that differ between two renders: where the motif is. */
function diffCentroid(a, b) {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 90) {
      const px = (i / 4) % a.w;
      const py = Math.floor(i / 4 / a.w);
      sx += px; sy += py; n++;
    }
  }
  return { x: sx / n, y: sy / n, n };
}

try {
  // the older checks click pieces across the whole mat: start with the mirror docked, not floating over it
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('e2e-init')) { sessionStorage.setItem('e2e-init', '1'); localStorage.setItem('scarcies.mirror', 'dock'); localStorage.setItem('scarcies.drapeQuality', 'full'); } } catch {} });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => !!window.__scarcies);
  const s0 = await waitSettled();
  check('cloth simulation sews and settles (not a static mesh)', s0.maxSeamGap < 3 && s0.maxPenetration < 2 && s0.time > 4, s0);
  await page.screenshot({ path: `${OUT}/e2e-01-start.png` });
  const body = await H(() => window.__scarcies.body());
  const chestY = body.landmarks.chestY;

  // --- garment length +50 mm ---
  const p0 = await H(() => window.__scarcies.getPattern().dimensions.length);
  const frontH = () => H(() => { const f = window.__scarcies.getPattern().pieces.find((p) => p.id === 'front'); let a = Infinity, b = -Infinity; for (const e of f.edges) for (const q of e.points) { a = Math.min(a, q.y); b = Math.max(b, q.y); } return b - a; });
  const fh0 = await frontH();
  const g0 = await garmentMetrics(chestY);
  let t = await simTime();
  await H(() => window.__scarcies.setProject((p) => ((p.garment.length += 50), p)));
  const s1 = await waitSettled(t);
  const fh1 = await frontH();
  const g1 = await garmentMetrics(chestY);
  check('pattern: front piece height grows by exactly 50 mm', Math.abs(fh1 - fh0 - 50) < 1e-6, { before: fh0, after: fh1 });
  check('3D: simulated hem drops by about 50 mm (within 15 mm)', Math.abs(g0.minY - g1.minY - 50) < 15, { hemYBefore: g0.minY, hemYAfter: g1.minY, settle: s1.maxSeamGap });
  await page.screenshot({ path: `${OUT}/e2e-02-length+50.png` });

  // --- export reflects the change (plotter SVG height in mm) ---
  await page.click('[data-testid=tab-print]');
  await page.waitForTimeout(800);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'SVG (1:1, mm)' }).click();
  const svgPath = `${OUT}/e2e-pattern.svg`;
  await (await dl).saveAs(svgPath);
  const svg = readFileSync(svgPath, 'utf8');
  const svgH = Number(/height="([\d.]+)mm"/.exec(svg)[1]);
  check('export: SVG is in mm and contains the new length', /viewBox="0 0 [\d.]+ [\d.]+"/.test(svg) && svgH > 0, { svgHeightMm: svgH });

  const dlPdf = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tiled A4 PDF' }).click();
  const pdfPath = `${OUT}/e2e-pattern-A4.pdf`;
  await (await dlPdf).saveAs(pdfPath);
  const pdf = readFileSync(pdfPath).toString('latin1');
  const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]) * 25.4 / 72, Number(m[2]) * 25.4 / 72]);
  check('export: tiled PDF pages are exactly A4 (210 x 297 mm)', boxes.length > 1 && boxes.every(([w, h]) => Math.abs(w - 210) < 0.01 && Math.abs(h - 297) < 0.01), { pages: boxes.length });
  check('export: calibration square 100 mm drawn at 1:1', pdf.includes('2.8346 0 0 -2.8346 0 841.8898 cm') && pdf.includes('10 60 m\n110 60 l\n110 160 l\n10 160 l\nh'), {});

  const dlPng = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PNG (transparent)' }).click();
  await (await dlPng).saveAs(`${OUT}/e2e-illustration.png`);
  const png = readFileSync(`${OUT}/e2e-illustration.png`);
  check('export: illustration PNG written (RGBA)', png.slice(1, 4).toString() === 'PNG' && png[25] === 6, { bytes: png.length, colorType: png[25] });
  const dlJpg = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JPEG (white)' }).click();
  await (await dlJpg).saveAs(`${OUT}/e2e-illustration.jpg`);
  const dlTech = page.waitForEvent('download');
  await page.locator('.card').nth(2).getByRole('button', { name: 'PDF' }).click();
  await (await dlTech).saveAs(`${OUT}/e2e-tech-sheet.pdf`);
  check('export: illustration JPEG and technical sheet PDF written', readFileSync(`${OUT}/e2e-illustration.jpg`)[0] === 0xff && readFileSync(`${OUT}/e2e-tech-sheet.pdf`).toString('latin1', 0, 5) === '%PDF-', {});
  await page.screenshot({ path: `${OUT}/e2e-03-print-desk.png` });
  await page.click('[data-testid=stage-design]');

  // --- save, reload, reopen ---
  const saved = await H(() => window.__scarcies.serialize());
  writeFileSync(`${OUT}/e2e-project.scarcies`, saved);
  // unsaved work survives the reload (as it would a power cut): the app offers it back
  await page.waitForTimeout(2500); // autosave writes ~2 s after the last change
  await page.reload();
  await page.waitForFunction(() => !!window.__scarcies);
  const recoveryShown = await page.waitForSelector('[data-testid=recovery]', { timeout: 10000 }).then(() => true, () => false);
  const recoveryText = await H(() => document.querySelector('[data-testid=recovery]')?.textContent ?? '');
  await page.screenshot({ path: `${OUT}/autosave-restore-prompt.png` });
  if (recoveryShown) await page.click('[data-testid=recovery-restore]');
  await page.waitForTimeout(300);
  const restored = await H(() => window.__scarcies.getPattern().dimensions.length);
  const restoredState = await H(() => ({ title: document.title, status: document.querySelector('[data-testid=save-state]')?.textContent ?? '' }));
  check('Autosave: after the page goes away with unsaved work, the next start offers it back and restores the +50 mm length, still marked unsaved', recoveryShown && Math.abs(restored - (p0 + 50)) < 1e-6 && restoredState.title.startsWith('* ') && /Unsaved/.test(restoredState.status), { recoveryShown, recoveryText: recoveryText.slice(0, 160), restored, expected: p0 + 50, ...restoredState, leavePrompts });
  // Save changes? before File > New replaces the unsaved work; Cancel keeps it
  await page.click('[data-testid=menu-file]');
  await page.click('[data-testid="cmd-file.new"]');
  await page.click('[data-testid="new-iro-buba"]');
  const askShown = await page.waitForSelector('[data-testid=save-changes]', { timeout: 5000 }).then(() => true, () => false);
  await page.screenshot({ path: `${OUT}/autosave-save-changes.png` });
  if (askShown) await page.click('[data-testid=save-changes-cancel]');
  const kept = await H(() => ({ garment: window.__scarcies.getPattern().garment, len: window.__scarcies.getPattern().dimensions.length }));
  check('Save changes?: starting a new project over unsaved work asks first, and Cancel keeps the work', askShown && kept.garment === 'kaftan' && Math.abs(kept.len - (p0 + 50)) < 1e-6, { askShown, ...kept });
  // and Don't save lets the new project replace it (a fresh kaftan, so reopening the saved file below changes the drape again)
  await page.click('[data-testid=menu-file]');
  await page.click('[data-testid="cmd-file.new"]');
  await page.click('[data-testid="new-kaftan-classic"]');
  await page.click('[data-testid=save-changes-discard]');
  const fresh = await H(() => ({ len: window.__scarcies.getPattern().dimensions.length, title: document.title }));
  check("Save changes?: Don't save starts the new project and it is not marked unsaved", Math.abs(fresh.len - p0) < 1e-6 && !fresh.title.startsWith('* '), fresh);
  await waitSettled();
  t = await simTime();
  await H((text) => window.__scarcies.loadProjectText(text), saved);
  await waitSettled(t);
  const reopened = await H(() => ({ len: window.__scarcies.getPattern().dimensions.length, notice: document.querySelector('.notice')?.textContent ?? '' }));
  const fh2 = await frontH();
  const g2 = await garmentMetrics(chestY);
  check('save/reopen: length and front height preserved, no drift warnings', Math.abs(reopened.len - (p0 + 50)) < 1e-6 && Math.abs(fh2 - fh1) < 1e-6 && !reopened.notice.includes('warning'), reopened);
  check('save/reopen: 3D garment re-drapes to the same hem height (within 10 mm)', Math.abs(g2.minY - g1.minY) < 10, { before: g1.minY, after: g2.minY });
  check('save/reopen: project embeds its image assets', Object.values(JSON.parse(saved).assets).every((a) => a.dataUrl.startsWith('data:')), { assets: Object.keys(JSON.parse(saved).assets) });

  // --- body change independent of ease ---
  const before = await H(() => ({ chest: window.__scarcies.getProject().client.measurements.chest, ease: window.__scarcies.getProject().garment.chestEase, finished: window.__scarcies.getPattern().dimensions.finishedChest }));
  t = await simTime();
  await H(() => window.__scarcies.setProject((p) => ((p.client.measurements.chest += 120), p)));
  await waitSettled(t);
  const after = await H(() => ({ chest: window.__scarcies.getProject().client.measurements.chest, ease: window.__scarcies.getProject().garment.chestEase, finished: window.__scarcies.getPattern().dimensions.finishedChest }));
  const body2 = await H(() => window.__scarcies.body());
  const g3 = await garmentMetrics(chestY);
  check('body change: ease unchanged, finished chest = body chest + ease', after.ease === before.ease && Math.abs(after.finished - (after.chest + after.ease)) < 1e-6, { before, after });
  check('body change: avatar chest station grows', body2.torso[3].l > body.torso[3].l, { before: body.torso[3], after: body2.torso[3] });
  check('body change: simulated garment responds (chest width or depth grows)', g3.chestWidth + g3.chestDepth > g2.chestWidth + g2.chestDepth + 20, { before: g2, after: g3 });
  const savedAgain = JSON.parse(await H(() => window.__scarcies.serialize()));
  check('body change: saved pattern snapshot matches drafting settings', Math.abs(savedAgain.patternSnapshot.dimensions.finishedChest - (after.chest + after.ease)) < 0.01, savedAgain.patternSnapshot.dimensions);
  await page.screenshot({ path: `${OUT}/e2e-04-chest+120.png` });

  // --- motif move shows in the 3D preview and illustration ---
  // render with the motif, without it, and after moving it 200 mm down
  await H(() => window.__scarcies.pauseSim(true));
  await page.waitForTimeout(500);
  const withMotif = await frontPixels();
  const motif = await H(() => window.__scarcies.getProject().motifs[0]);
  await H(() => window.__scarcies.setProject((p) => ((p.motifs = []), p)));
  await page.waitForTimeout(1200);
  const noMotif = await frontPixels();
  await H((m) => window.__scarcies.setProject((p) => ((p.motifs = [{ ...m, y: m.y + 200 }]), p)), motif);
  await page.waitForTimeout(1200);
  const moved = await frontPixels();
  await H(() => window.__scarcies.pauseSim(false));
  const c0 = diffCentroid(withMotif, noMotif);
  const c1 = diffCentroid(moved, noMotif);
  check('motif: moving it 200 mm down the front panel moves it down in the front render (same render as the illustration)', c0.n > 200 && c1.n > 200 && c1.y - c0.y > 40 && Math.abs(c1.x - c0.x) < 15, { before: c0, after: c1, pxPerMmApprox: 900 / 2700 });
  check('illustration: transparent background', withMotif.data[3] === 0, { cornerAlpha: withMotif.data[3] });
  await page.screenshot({ path: `${OUT}/e2e-05-motif-moved.png` });

  // --- fabric presets affect drape ---
  const drape = {};
  await page.click('[data-testid=layer-fabric]');
  for (const id of ['bazin', 'chiffon']) {
    await page.selectOption('[data-testid=f-preset]', id);
    await page.waitForTimeout(500);
    await waitSettled();
    await page.waitForTimeout(1000);
    drape[id] = await garmentMetrics(chestY);
    await page.screenshot({ path: `${OUT}/e2e-06-${id}.png` });
  }
  check('fabric presets visibly change drape (hem width or sleeve droop differs)', Math.abs(drape.bazin.hemWidth - drape.chiffon.hemWidth) > 20 || Math.abs(drape.bazin.sleeveMeanY - drape.chiffon.sleeveMeanY) > 15, drape);


  // --- fashion canvas: layers, Reshape, Fit Warp, Seam Pen, Fabric Fill, history ---
  const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  const dragBy = async (from, dx, dy) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + (dx * i) / 8, from.y + (dy * i) / 8);
    await page.mouse.up();
    await page.waitForTimeout(300);
  };
  const state = () => H(() => ({ len: window.__scarcies.getPattern().dimensions.length, chest: window.__scarcies.getPattern().dimensions.finishedChest, slit: window.__scarcies.getPattern().dimensions.sideSlit, block: { ...window.__scarcies.getProject().garment }, alts: window.__scarcies.getProject().alterations, fills: window.__scarcies.getProject().pieceFabrics, hist: window.__scarcies.history() }));
  await page.keyboard.press('v');
  await page.click('[data-testid=tool-reshape]');
  const k0 = await state();
  const hemH = center(await page.locator('[data-testid="handle-front:hem"] circle').boundingBox());
  const sideH = center(await page.locator('[data-testid="handle-front:side"] circle').boundingBox());
  // the flare handle must be on the mat (not dragged here)
  const _flareH = center(await page.locator('[data-testid="handle-front:flare"] circle').boundingBox());
  await dragBy(hemH, 0, 25);
  const k1 = await state();
  const hemAlt = k1.alts.find((a) => a.deltas.length !== undefined);
  check('Reshape: dragging the hem handle adds an alteration layer; pattern length = block + layer; block and measurements unchanged',
    k1.alts.length === k0.alts.length + 1 && hemAlt && hemAlt.deltas.length > 20 && Math.abs(k1.len - (k0.len + hemAlt.deltas.length)) < 0.01 && k1.block.length === k0.block.length && k1.hist.labels.at(-1) === 'Reshape: hem',
    { before: k0.len, after: k1.len, layer: hemAlt, lastStep: k1.hist.labels.at(-1) });
  await page.click(`[data-testid=layer-alt-${hemAlt.id}] .eye`);
  const kHidden = await state();
  await page.click(`[data-testid=layer-alt-${hemAlt.id}] .eye`);
  const kShown = await state();
  check('Layers: hiding the alteration restores the block length, showing it re-applies it', Math.abs(kHidden.len - k0.len) < 0.01 && Math.abs(kShown.len - k1.len) < 0.01, { hidden: kHidden.len, shown: kShown.len });
  await page.mouse.click(5, 300); // focus away from inputs
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  const kUndo = await state();
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+y');
  const kRedo = await state();
  check('History: Ctrl+Z takes the hem change back out, Ctrl+Y puts it back', Math.abs(kUndo.len - k0.len) < 0.01 && kUndo.alts.length === k0.alts.length && Math.abs(kRedo.len - k1.len) < 0.01, { undo: kUndo.len, redo: kRedo.len });

  // Fit Warp: drag outwards in the upper front near the right side seam
  await page.keyboard.press('w');
  await dragBy({ x: sideH.x - 30, y: sideH.y + 20 }, 12, 0);
  const k2 = await state();
  const warpAlt = k2.alts.find((a) => a.tool === 'warp');
  check('Fit Warp: dragging outwards in the chest area lets out chest ease on a new layer', warpAlt && warpAlt.deltas.chestEase > 0 && k2.chest > k1.chest + 20 && k2.block.chestEase === k0.block.chestEase, { layer: warpAlt, chest: [k1.chest, k2.chest] });

  // Seam Pen: click on the side seam 70% of the way from underarm to hem; the slit should start there
  // --- free-form drafting: Direct Select points, exact lengths, Seam Pen curves ---
  const node = async (pieceKey) => center(await page.locator(`[data-testid="node-${pieceKey}"]`).first().boundingBox());
  const geo = () => H(() => {
    const p = window.__scarcies.getPattern();
    const L = (pid, id) => { const e = p.pieces.find((x) => x.id === pid).edges.find((x) => x.id === id); let s = 0; for (let i = 1; i < e.points.length; i++) s += Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].y - e.points[i - 1].y); return s; };
    const neck = p.pieces.find((x) => x.id === 'front').edges.find((e) => e.id === 'neckline').points;
    const low = neck.reduce((a, b) => (b.y > a.y ? b : a));
    const side = p.pieces.find((x) => x.id === 'front').edges.find((e) => e.id === 'sideR');
    return { neckDepth: p.dimensions.frontNeckDepth, neckLowX: low.x, shoulderF: L('front', 'shoulderR'), shoulderFL: L('front', 'shoulderL'), shoulderB: L('back', 'shoulderR'), sideF: L('front', 'sideR'), sideB: L('back', 'sideR'), sidePts: side.points.length, seamText: document.querySelector('[data-testid=seam-check]')?.textContent ?? '' };
  });
  await page.keyboard.press('a');
  await page.waitForTimeout(200);
  const fg0 = await geo();
  await dragBy(await node('front-neckline@mid'), 6, 14);
  const fg1 = await geo();
  check('Direct Select: dragging the neckline point deepens the neck; with mirroring the point stays on the centre front', fg1.neckDepth > fg0.neckDepth + 25 && Math.abs(fg1.neckLowX) < 1, { before: fg0.neckDepth, after: fg1.neckDepth, lowestX: fg1.neckLowX });
  const sp1 = await node('front-shoulderR@0');
  const sp2 = await node('front-armholeR@0');
  await page.mouse.click((sp1.x + sp2.x) / 2, (sp1.y + sp2.y) / 2);
  await page.waitForTimeout(200);
  await page.fill('[data-testid=edge-length]', '15');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const fg2 = await geo();
  check('Exact length: typing 15 cm for the shoulder seam sets both shoulders on front and back to 150 mm', [fg2.shoulderF, fg2.shoulderFL, fg2.shoulderB].every((x) => Math.abs(x - 150) < 0.1), fg2);
  await page.keyboard.press('p');
  const up = await node('front-sideR@0');
  const stp = await node('front-slitR@0');
  const pmid = { x: (up.x + stp.x) / 2, y: (up.y + stp.y) / 2 };
  await page.mouse.move(pmid.x, pmid.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(pmid.x - i * 2, pmid.y + i * 6);
  await page.mouse.up();
  await page.waitForTimeout(300);
  // shape the waist: move the new point inwards with Direct Select
  await page.keyboard.press('a');
  const added = await H(() => window.__scarcies.getProject().alterations.flatMap((a) => (a.shape?.front?.inserted ?? []).filter((x) => x.edgeId === 'sideR').map((x) => `sideR~${x.id}`))[0]);
  if (added) await dragBy(await node(`front-${added}`), -10, 0);
  const fg3 = await geo();
  check('Seam Pen: a point added on the side seam and pulled makes a curved side; front and back side seams stay equal and every seam still matches',
    !!added && fg3.sidePts > 10 && Math.abs(fg3.sideF - fg3.sideB) < 0.1 && fg3.seamText.includes('seams match'), { added, sidePts: fg3.sidePts, front: fg3.sideF, back: fg3.sideB, seamCheck: fg3.seamText });
  await page.screenshot({ path: `${OUT}/e2e-07b-freehand.png` });
  // one seam on its own: Alt-drag moves only the front side seam; Ctrl+Z puts it back
  if (added) {
    const from = await node(`front-${added}`);
    await page.keyboard.down('Alt');
    await dragBy(from, -12, 0);
    await page.keyboard.up('Alt');
    const fg4 = await geo();
    check('Matching seams: Alt-drag moves the front side seam on its own; the back side seam stays', Math.abs(fg4.sideF - fg3.sideF) > 0.5 && Math.abs(fg4.sideB - fg3.sideB) < 0.01, { front: [fg3.sideF, fg4.sideF], back: [fg3.sideB, fg4.sideB] });
    await page.mouse.click(5, 300);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
  }
  // darts: click the side seam with the Dart tool, drag its point, type a width; sewn closed in 3D; then undone
  {
    const darts = () => H(() => {
      const p = window.__scarcies.getPattern();
      const e = (id) => p.pieces.find((x) => x.id === 'front').edges.find((x) => x.id === id);
      return { R: (e('sideR').darts ?? []).length, L: (e('sideL').darts ?? []).length, layer: window.__scarcies.getProject().alterations.flatMap((a) => a.shape?.front?.darts ?? []) };
    });
    const tD = await simTime();
    await page.keyboard.press('d');
    await page.waitForTimeout(250);
    // a point on the front side seam, mapped from pattern millimetres to the screen through the piece's own transform
    const onSide = await H(() => {
      const e = window.__scarcies.getPattern().pieces.find((x) => x.id === 'front').edges.find((x) => x.id === 'sideR');
      const q = e.points[Math.floor(e.points.length * 0.3)];
      const g = document.querySelector('[data-piece="front"]');
      const m = g.getScreenCTM();
      const pt = new DOMPoint(q.x, q.y).matrixTransform(m);
      return { x: pt.x, y: pt.y, pxPerMm: Math.hypot(m.a, m.b) };
    });
    await page.mouse.move(onSide.x, onSide.y);
    await page.mouse.click(onSide.x, onSide.y);
    await page.waitForTimeout(300);
    const d1 = await darts();
    check('Dart tool: clicking the side seam adds a dart there, mirrored on the other side seam', d1.R === 1 && d1.L === 1 && d1.layer.length === 2, d1);
    const pt = center(await page.locator('[data-testid="dart-front-sideR"] .dart-point').boundingBox());
    // drag the point 50 mm inwards whatever the zoom (the mat's size depends on the panels around it)
    await dragBy(pt, -50 * onSide.pxPerMm, 0);
    const d2 = await darts();
    await page.fill('[data-testid=dart-width]', '4');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const d3 = await darts();
    check('Dart: dragging its point lengthens it, and typing 4 cm sets its width on both twins', d2.layer[0].length > d1.layer[0].length + 10 && d3.layer.every((x) => x.width === 40), { before: d1.layer, dragged: d2.layer, typed: d3.layer });
    const dStats = await waitSettled(tD);
    await page.screenshot({ path: `${OUT}/e2e-07c-dart.png` });
    // (the realistic mannequin's rounder chest pulls on the sewn dart a little more than the simple shape did)
    check('Dart: the garment drapes with the dart sewn shut (seams closed)', dStats.maxSeamGap < 4.5, { stats: dStats });
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    const d4 = await darts();
    check('Dart: undo takes it out again', d4.R === 0 && d4.layer.length === 0, d4);
    // a fish-eye dart: click inside the front, away from its lines
    const inFront = await H(() => {
      const f = window.__scarcies.getPattern().pieces.find((x) => x.id === 'front');
      const pts = f.edges.flatMap((e) => e.points);
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const m = document.querySelector('[data-piece="front"]').getScreenCTM();
      const pt = new DOMPoint(x0 + (x1 - x0) * 0.3, y0 + (y1 - y0) * 0.45).matrixTransform(m);
      return { x: pt.x, y: pt.y };
    });
    await page.mouse.move(inFront.x, inFront.y);
    await page.mouse.click(inFront.x, inFront.y);
    await page.waitForTimeout(300);
    const fishes = () => H(() => ({ shown: (window.__scarcies.getPattern().pieces.find((x) => x.id === 'front').fishEyes ?? []).length, layer: window.__scarcies.getProject().alterations.flatMap((a) => a.shape?.front?.darts ?? []).filter((d) => d.kind === 'fisheye') }));
    const f1 = await fishes();
    await page.fill('[data-testid=fisheye-width]', '3');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const f2 = await fishes();
    check('Fish-eye dart: clicking inside the front adds one with its mirror, and typing 3 cm sets both', f1.shown === 2 && f1.layer.length === 2 && f2.layer.every((d) => d.width === 30) && (await page.locator('[data-testid=fisheye-front]').count()) === 2, { f1, f2 });
    for (let i = 0; i < 2; i++) await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    const f3 = await fishes();
    check('Fish-eye dart: undo takes it out again', f3.shown === 0 && f3.layer.length === 0, f3);
    await page.keyboard.press('a');
  }
  const _k3 = await state();

  // Fabric Fill: sleeves in the indigo fabric
  await page.keyboard.press('f');
  await page.click('[data-testid="fill-fabric:indigo-resist"]');
  const sleeveBox = await page.locator('[data-piece="sleeve#R"]').boundingBox();
  await page.mouse.click(sleeveBox.x + sleeveBox.width / 2, sleeveBox.y + sleeveBox.height * 0.6);
  await page.waitForTimeout(300);
  const k4 = await state();
  check('Fabric Fill: clicking the sleeve cuts it from the chosen fabric', k4.fills.sleeve?.assetId === 'fabric:indigo-resist' && !k4.fills.front, { fills: k4.fills });
  await page.keyboard.press('v');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/e2e-07-canvas-tools.png` });

  const savedLayers = await H(() => window.__scarcies.serialize());
  await H((text) => window.__scarcies.loadProjectText(text), savedLayers);
  await page.waitForTimeout(300);
  const k5 = await state();
  check('Save and reopen keeps alteration layers and fabric fills with the same pattern', k5.alts.length === k4.alts.length && Math.abs(k5.len - k4.len) < 0.01 && Math.abs(k5.slit - k4.slit) < 0.01 && k5.fills.sleeve?.assetId === 'fabric:indigo-resist', { len: [k4.len, k5.len], alts: k5.alts.length });
  // --- design library: fabrics, prints, motifs, palettes, colourways ---
  await page.click('[data-testid="open-library"]');
  await page.fill('[data-testid="lib-search"]', 'kente');
  await page.click('[data-testid="lib-material:kente"]');
  await page.screenshot({ path: `${OUT}/e2e-08-library.png` });
  await page.click('[data-testid="lib-main"]');
  await page.waitForTimeout(300);
  const fab = await H(() => window.__scarcies.getProject().fabric);
  check('Library: choosing kente as the main fabric sets its print and its drape preset', fab.assetId.startsWith('lib:print:strip-weave@') && fab.materialId === 'kente' && fab.presetId === 'handwoven-strip', fab);

  await page.keyboard.press('f');
  await page.click('[data-testid="open-library-fill"]');
  await page.click('[data-testid="lib-tab-print"]');
  await page.fill('[data-testid="lib-search"]', 'adire oniko');
  await page.click('[data-testid="lib-print:adire-oniko"]');
  await page.click('[data-testid="lib-fill"]');
  const frontBox = await page.locator('[data-piece="front"]').boundingBox();
  const clickFront = () => page.mouse.click(frontBox.x + frontBox.width / 2, frontBox.y + frontBox.height * 0.6);
  await clickFront();
  await page.waitForTimeout(300);
  const k6 = await state();
  check('Library + Fabric Fill: a library print fills the front piece', k6.fills.front?.assetId?.startsWith('lib:print:adire-oniko@adire-indigo'), { fills: k6.fills });

  await page.keyboard.press('c');
  await page.click('[data-testid="cw-gara-kola"]');
  await clickFront();
  await page.waitForTimeout(500);
  const k7 = await H(() => { const p = window.__scarcies.getProject(); const a = p.assets[p.pieceFabrics.front.assetId]; return { id: a.id, recipe: a.recipe }; });
  check('Colourway: clicking the front redraws its print in the chosen palette', k7.id.startsWith('lib:print:adire-oniko@gara-kola') && k7.recipe.paletteId === 'gara-kola', k7);
  const sleeveBox2 = await page.locator('[data-piece="sleeve#R"]').boundingBox();
  await page.mouse.click(sleeveBox2.x + sleeveBox2.width / 2, sleeveBox2.y + sleeveBox2.height * 0.6);
  await page.waitForFunction(() => window.__scarcies.getProject().pieceFabrics.sleeve?.assetId?.startsWith('cw:'), null, { timeout: 10000 }).catch(() => {});
  const k8 = await H(() => { const p = window.__scarcies.getProject(); const a = p.assets[p.pieceFabrics.sleeve.assetId]; return { id: a.id, png: a.dataUrl.startsWith('data:image/png'), src: a.recipe?.sourceAssetId }; });
  check('Colourway: a non-library fabric (bundled indigo resist) is recoloured with a gradient map and keeps its original', k8.id.startsWith('cw:fabric:indigo-resist@gara-kola') && k8.png && k8.src === 'fabric:indigo-resist', k8);
  await page.keyboard.down('Alt');
  await page.mouse.click(sleeveBox2.x + sleeveBox2.width / 2, sleeveBox2.y + sleeveBox2.height * 0.6);
  await page.keyboard.up('Alt');
  await page.waitForTimeout(300);
  const k9 = await state();
  check('Colourway: Alt-click returns the sleeve to its original colours', k9.fills.sleeve?.assetId === 'fabric:indigo-resist', { fills: k9.fills });

  await page.keyboard.press('s');
  await page.click('[data-testid="open-library-stamp"]');
  await page.fill('[data-testid="lib-search"]', 'agbada');
  await page.click('[data-testid="lib-motif:agbada-spiral"]');
  await page.click('[data-testid="lib-stamp"]');
  await page.mouse.click(frontBox.x + frontBox.width / 2, frontBox.y + frontBox.height * 0.35);
  await page.waitForTimeout(300);
  const k10 = await H(() => window.__scarcies.getProject().motifs.map((m) => m.assetId));
  check('Library + Motif Stamp: the agbada spiral motif is stamped on the front', k10.some((id) => id.startsWith('lib:motif:agbada-spiral@')), { motifs: k10 });

  await page.click('[data-testid="open-library"]');
  await page.click('[data-testid="lib-tab-palette"]');
  await page.click('[data-testid="lib-add-palette"]');
  await page.fill('[data-testid="lib-ed-name"]', 'Freetown sunset');
  await page.click('[data-testid="lib-ed-save"]');
  await page.fill('[data-testid="lib-search"]', 'freetown');
  const found = await page.locator('.lib-grid .lib-card:not(.add)', { hasText: 'Freetown sunset' }).count();
  const stored = await H(() => window.__scarcies.stored('scarcies-studio.user-library.v1') ?? '');
  check('Library: a new palette is added, searchable, and kept on this computer', found === 1 && stored.includes('Freetown sunset'), { found, storedBytes: stored.length });
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/e2e-09-library-on-canvas.png` });

  const savedLib = await H(() => window.__scarcies.serialize());
  await H((text) => window.__scarcies.loadProjectText(text), savedLib);
  await page.waitForTimeout(300);
  const k11 = await H(() => { const p = window.__scarcies.getProject(); return { front: p.pieceFabrics.front?.assetId, embedded: !!p.assets[p.pieceFabrics.front?.assetId], material: p.fabric.materialId }; });
  const libNotice = await page.locator('.notice').innerText().catch(() => '');
  check('Save and reopen keeps library fabrics, colourways and the fabric type, with no missing-asset warnings', k11.embedded && k11.front?.includes('@gara-kola') && k11.material === 'kente' && !libNotice.includes('missing'), { ...k11, notice: libNotice });

  // back to a plain block for the timing check below
  await H(() => window.__scarcies.setProject((p) => ((p.alterations = []), (p.pieceFabrics = {}), p)));

  // --- UI stays responsive while simulating ---
  t = await simTime();
  const lat = await H(async () => {
    const t0 = performance.now();
    window.__scarcies.setProject((p) => ((p.garment.length -= 50), p));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t0;
  });
  check('pattern edit applies within 150 ms while the solver runs in a worker', lat < 150, { ms: lat });

  // React re-drafts after a scripted edit on its next render, which can take
  // more than one frame on a busy machine: poll for the new value (up to 3 s).
  await page.evaluate(() => {
    window.__waitFor = (get, ok) =>
      new Promise((resolve) => {
        const t0 = performance.now();
        const tick = () => {
          const x = get();
          if (ok(x) || performance.now() - t0 > 3000) resolve(x);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
  });
  // --- second garment: iro and buba ---
  t = await simTime();
  await newFrom('iro-buba');
  await page.waitForTimeout(500);
  const ib = await H(() => {
    const p = window.__scarcies.getProject();
    const pat = window.__scarcies.getPattern();
    return {
      garment: p.template.garment,
      pieces: pat.pieces.map((x) => x.id),
      heading: [...document.querySelectorAll('h2')].map((h) => h.textContent).find((x) => x?.includes('block')) ?? null,
      seams: document.querySelector('[data-testid=seam-check]')?.textContent ?? '',
      layerPieces: [...document.querySelectorAll('.layers li')].map((li) => li.textContent?.trim() ?? '').filter((x) => /Wrapper|Blouse|Sleeve/.test(x)),
    };
  });
  check('Iro and buba template: blouse front, back, sleeve pair and wrapper are drafted, every seam matches', ib.garment === 'iro-buba' && ib.pieces.join() === 'front,back,sleeve#R,sleeve#L,wrapper' && !/differs|no partner/.test(ib.seams), ib);
  await page.screenshot({ path: `${OUT}/e2e-iro-buba-pattern.png` });
  const ibStats = await waitSettled(t);
  const ib3d = await H(() => {
    const g = window.__scarcies.garment();
    const L = window.__scarcies.body().landmarks;
    const P = g.positions;
    const w = g.pieces.find((p) => p.id === 'wrapper');
    let top = -Infinity, bottom = Infinity;
    for (let i = w.start; i < w.start + w.count; i++) { top = Math.max(top, P[3 * i + 1]); bottom = Math.min(bottom, P[3 * i + 1]); }
    return { wrapperTop: top, wrapperBottom: bottom, waistY: L.waistY };
  });
  check('Iro and buba drapes: wrapper tied at the waist and hanging, seams closed', Math.abs(ib3d.wrapperTop - ib3d.waistY) < 15 && ib3d.wrapperTop - ib3d.wrapperBottom > 800 && ibStats.maxSeamGap < 6 && ibStats.maxPenetration < 2, { ...ib3d, stats: ibStats });
  await page.screenshot({ path: `${OUT}/e2e-iro-buba-3d.png` });
  // a Reshape on the blouse uses its own parameters (waist ease), not the kaftan's
  const wl = await H(() => {
    window.__scarcies.setProject((p) => ((p.garment.waistEase += 40), p));
    return window.__waitFor(() => window.__scarcies.getPattern().dimensions.finishedWaist, (x) => Math.abs(x - 1040) < 0.5);
  });
  check('Iro and buba: waist ease changes the blouse waist', Math.abs(wl - (880 + 120 + 40)) < 0.5, { finishedWaist: wl });

  // --- third garment: long-sleeve shirt ---
  t = await simTime();
  await newFrom('shirt-classic');
  await page.waitForTimeout(500);
  const sh = await H(() => {
    const p = window.__scarcies.getProject();
    const pat = window.__scarcies.getPattern();
    const labels = [...document.querySelectorAll('svg text')].map((t) => t.textContent ?? '');
    return {
      garment: p.template.garment,
      pieces: pat.pieces.map((x) => x.id),
      seams: document.querySelector('[data-testid=seam-check]')?.textContent ?? '',
      matLabels: labels.filter((x) => /CUFF|COLLAR|PLACKET|SLEEVE/.test(x)),
      marks: document.querySelectorAll('.piece-mark').length,
    };
  });
  check(
    'Shirt template: front, back, sleeves, cuffs, collar stand and placket are drafted, every seam matches, slash and button marks on the mat',
    sh.garment === 'shirt' && sh.pieces.join() === 'front,back,sleeve#R,sleeve#L,cuff#R,cuff#L,collar,placket' && !/differs|no partner/.test(sh.seams) && sh.matLabels.includes('CUFF ×4') && sh.marks >= 8,
    sh,
  );
  await page.screenshot({ path: `${OUT}/e2e-shirt-pattern.png` });
  const shStats = await waitSettled(t);
  const sh3d = await H(() => {
    const g = window.__scarcies.garment();
    const L = window.__scarcies.body().landmarks;
    const P = g.positions;
    const range = (id) => {
      const w = g.pieces.find((p) => p.id === id);
      let lo = Infinity, hi = -Infinity;
      for (let i = w.start; i < w.start + w.count; i++) { lo = Math.min(lo, P[3 * i + 1]); hi = Math.max(hi, P[3 * i + 1]); }
      return [lo, hi];
    };
    return { collar: range('collar'), cuffR: range('cuff#R'), hpsY: L.hpsY, waistY: L.waistY, pieces: g.pieces.map((p) => p.id) };
  });
  check(
    'Shirt drapes: collar stands round the neck, cuffs at the wrists, placket left flat, seams closed',
    sh3d.collar[0] > sh3d.hpsY - 80 && sh3d.collar[1] < sh3d.hpsY + 120 && sh3d.cuffR[1] < sh3d.waistY + 150 && !sh3d.pieces.includes('placket') && shStats.maxSeamGap < 4 && shStats.maxPenetration < 2,
    { ...sh3d, stats: shStats },
  );
  await page.screenshot({ path: `${OUT}/e2e-shirt-3d.png` });
  const cuffW = await H(() => {
    window.__scarcies.setProject((p) => ((p.garment.cuffWidth += 20), p));
    return window.__waitFor(() => window.__scarcies.getPattern().dimensions.cuffBand, (x) => Math.abs(x - 260) < 0.5);
  });
  check('Shirt: cuff round changes the cuff', Math.abs(cuffW - 260) < 0.5, { cuffBand: cuffW });

  // --- fourth garment: agbada ---
  t = await simTime();
  await newFrom('agbada');
  await page.waitForTimeout(500);
  const ag = await H(() => {
    const p = window.__scarcies.getProject();
    const pat = window.__scarcies.getPattern();
    return { garment: p.template.garment, pieces: pat.pieces.map((x) => x.id), seams: document.querySelector('[data-testid=seam-check]')?.textContent ?? '', width: pat.dimensions.panelWidth, marks: document.querySelectorAll('.piece-mark').length };
  });
  check('Agbada template: front and back panels and a chest pocket, seams match, pocket placement on the mat', ag.garment === 'agbada' && ag.pieces.join() === 'front,back,pocket' && !/differs|no partner/.test(ag.seams) && ag.marks >= 1 && Math.abs(ag.width - (460 + 2 * 620 * 0.85)) < 0.5, ag);
  await page.screenshot({ path: `${OUT}/e2e-agbada-pattern.png` });
  const agStats = await waitSettled(t);
  const ag3d = await H(() => {
    const g = window.__scarcies.garment();
    return { pieces: g.pieces.map((p) => p.id) };
  });
  check('Agbada drapes over the arms: seams closed, pocket left flat', agStats.maxSeamGap < 2 && agStats.maxPenetration < 2 && ag3d.pieces.join() === 'front,back', { ...ag3d, stats: agStats });
  await page.screenshot({ path: `${OUT}/e2e-agbada-3d.png` });

  // --- fifth garment: sokoto ---
  t = await simTime();
  await newFrom('sokoto');
  await page.waitForTimeout(500);
  const so = await H(() => {
    const pat = window.__scarcies.getPattern();
    return { pieces: pat.pieces.map((x) => x.id), seams: document.querySelector('[data-testid=seam-check]')?.textContent ?? '' };
  });
  check('Sokoto template: front and back of each leg, every seam matches', so.pieces.join() === 'legFront#R,legFront#L,legBack#R,legBack#L' && !/differs|no partner/.test(so.seams), so);
  await page.screenshot({ path: `${OUT}/e2e-sokoto-pattern.png` });
  const soStats = await waitSettled(t);
  const so3d = await H(() => {
    const g = window.__scarcies.garment();
    const L = window.__scarcies.body().landmarks;
    const P = g.positions;
    const pr = g.pieces.find((p) => p.id === 'legFront#R');
    let lo = Infinity, hi = -Infinity;
    for (let i = pr.start; i < pr.start + pr.count; i++) { lo = Math.min(lo, P[3 * i + 1]); hi = Math.max(hi, P[3 * i + 1]); }
    return { top: hi, bottom: lo, waistY: L.waistY };
  });
  check('Sokoto drapes: waist at the waist, legs to the ankles, seams closed', Math.abs(so3d.top - so3d.waistY) < 15 && so3d.bottom < 200 && soStats.maxSeamGap < 2 && soStats.maxPenetration < 2, { ...so3d, stats: soStats });
  await page.screenshot({ path: `${OUT}/e2e-sokoto-3d.png` });

  // --- embroidery and trims, on a fresh agbada ---
  await newFrom('agbada');
  await page.waitForTimeout(500);
  await page.click('[data-testid="open-library"]');
  await page.click('[data-testid="lib-tab-embroidery"]');
  await page.fill('[data-testid="lib-search"]', 'pocket');
  await page.click('[data-testid="lib-embroidery:pocket-panel"]');
  await page.click('[data-testid="lib-place-pocket"]');
  await page.waitForTimeout(300);
  const emb = await H(() => {
    const p = window.__scarcies.getProject();
    const pat = window.__scarcies.getPattern();
    const mark = pat.pieces.find((x) => x.id === 'front').marks.find((m) => m.kind === 'placement');
    const xs = mark.pts.map((q) => q.x), ys = mark.pts.map((q) => q.y);
    const m = p.motifs.find((x) => x.assetId.startsWith('lib:embroidery:pocket-panel@'));
    return m && { x: m.x, y: m.y, w: m.widthMm, inX: m.x > Math.min(...xs) && m.x < Math.max(...xs), inY: m.y > Math.min(...ys) && m.y < Math.max(...ys), markW: Math.max(...xs) - Math.min(...xs) };
  });
  check('Embroidery library: the pocket panel is placed on the agbada pocket in one click, inside the pocket', !!emb && emb.inX && emb.inY && emb.w < emb.markW, emb);
  await page.click('[data-testid=layer-fabric]');
  await page.click('[data-testid="choose-trim"]');
  await page.click('[data-testid="lib-trim:knot-band"]');
  await page.click('[data-testid="lib-use-trim"]');
  await page.click('[data-testid="trim-front-openingR"] input');
  await page.click('[data-testid="trim-front-hem"] input');
  await page.waitForTimeout(300);
  const trims = await H(() => window.__scarcies.getProject().trims.map((t) => `${t.pieceId}.${t.edgeId}:${t.assetId.split('@')[0]}`));
  check('Trim library: the knot band goes on both arm openings and the hem of the front', ['front.openingR', 'front.openingL', 'front.hem'].every((x) => trims.includes(`${x}:lib:trim:knot-band`)), { trims });
  // your own trim: a photo of a strip taken upright is turned to run along the edge, kept in the library, and used
  const trimPng = await H(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 300; const x = c.getContext('2d'); for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? '#c8102e' : '#f4c542'; x.fillRect(0, i * 30, 60, 30); } return c.toDataURL('image/png').split(',')[1]; });
  await page.click('[data-testid="choose-trim"]');
  await page.click('[data-testid="lib-tab-trim"]');
  const chooser = page.waitForEvent('filechooser');
  await page.click('[data-testid="lib-add-trim"]');
  await (await chooser).setFiles({ name: 'market-ribbon.png', mimeType: 'image/png', buffer: Buffer.from(trimPng, 'base64') });
  await page.waitForSelector('[data-testid=lib-ed-name]');
  await page.fill('[data-testid=lib-ed-width]', '30');
  await page.click('[data-testid=lib-ed-save]');
  await page.click('[data-testid="lib-use-trim"]');
  const userTrim = await H(() => JSON.parse(window.__scarcies.stored('scarcies-studio.user-library.v1') ?? '{}').trims?.map((t) => ({ name: t.name, w: t.widthPx, h: t.heightPx, mm: t.widthMm })) ?? []);
  await page.click('[data-testid="trim-back-hem"] input');
  await page.waitForTimeout(300);
  const usedTrim = await H(() => window.__scarcies.getProject().trims.filter((t) => t.pieceId === 'back' && t.edgeId === 'hem').map((t) => ({ id: t.assetId, w: t.widthMm, kind: window.__scarcies.getProject().assets[t.assetId]?.kind })));
  check('Your own trim photo: added in the Trims tab (turned to run along the edge), kept on this computer, and sewn on the back hem at its real width', userTrim.length === 1 && userTrim[0].name === 'market-ribbon' && userTrim[0].w > userTrim[0].h && usedTrim.some((t) => t.id.startsWith('lib:trim:user-') && t.w === 30 && t.kind === 'trim'), { userTrim, usedTrim });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/e2e-embroidery-trims.png` });

  // --- workshop blocks: save the agbada (with a shorter-hem alteration) and start a new project from it ---
  await H(() => window.__scarcies.setProject((p) => ((p.alterations = [...p.alterations, { id: 'e2e-short', name: 'Shorter', visible: true, tool: 'manual', deltas: { length: -100 } }]), p)));
  await page.waitForTimeout(300);
  const blkBefore = await H(() => ({ length: window.__scarcies.getPattern().dimensions.length }));
  await page.click('[data-testid=layer-block]');
  await page.click('[data-testid=save-as-block]');
  await page.fill('[data-testid=block-name]', 'House agbada, short');
  await page.click('[data-testid=block-save]');
  const blkStored = await H(() => JSON.parse(window.__scarcies.stored('scarcies-studio.blocks.v1') ?? '{}').blocks?.map((b) => b.name) ?? []);
  await page.click('[data-testid=menu-file]');
  await page.click('[data-testid="cmd-file.new"]');
  await page.click('[data-testid=new-tab-blocks]');
  await page.locator('.new-card', { hasText: 'House agbada, short' }).click();
  await skipSave();
  await page.waitForTimeout(500);
  const blkAfter = await H(() => { const p = window.__scarcies.getProject(); return { template: p.template.id, garment: p.template.garment, alterations: p.alterations.length, trims: p.trims.length, length: window.__scarcies.getPattern().dimensions.length }; });
  check('Workshop blocks: a design saved as a block is kept on this computer and starts a new project with the same cut', blkStored.includes('House agbada, short') && blkAfter.template.startsWith('block:') && blkAfter.garment === 'agbada' && blkAfter.alterations === 0 && blkAfter.trims === 0 && Math.abs(blkAfter.length - blkBefore.length) < 0.01, { blkStored, blkBefore, blkAfter });
  await page.click('[data-testid=layer-block]');
  await page.screenshot({ path: `${OUT}/e2e-workshop-block.png` });

  // --- ensemble: agbada over buba over sokoto ---
  t = await simTime();
  await newFrom('agbada-ensemble');
  await page.waitForTimeout(500);
  const ens = await H(() => ({
    tabs: [...document.querySelectorAll('.part-tabs .part-tab')].map((b) => b.textContent),
    garment: window.__scarcies.getPattern().garment,
  }));
  check('Ensemble template: a tab for each garment, robe outermost and open first', ens.tabs.length === 3 && ens.garment === 'agbada', ens);
  await page.click('.part-tabs .part-tab-wrap:nth-child(3) .part-tab');
  const ensPart = await H(() => window.__waitFor(() => window.__scarcies.getPattern().garment, (g) => g === 'sokoto'));
  check('Ensemble: switching tabs opens the trousers on the cutting mat', ensPart === 'sokoto', { ensPart });
  await page.screenshot({ path: `${OUT}/e2e-ensemble-pattern.png` });
  const ensStats = await waitSettled(t);
  const ens3d = await H(() => window.__scarcies.garment().pieces.map((p) => p.id));
  // On the realistic mannequin the robe's shoulder seams rest on a sloping, rounded shoulder over two
  // layers and open a few mm more than on the simple shape (3 to 6 mm, cloth is about 4 mm thick here)
  check('Ensemble drapes all three garments together, seams closed', ens3d.some((x) => x.endsWith(':legFront#R')) && ens3d.includes('front') && ens3d.some((x) => /:front$/.test(x)) && ensStats.maxSeamGap < ENSEMBLE_GAP, { pieces: ens3d, stats: ensStats });
  await page.screenshot({ path: `${OUT}/e2e-ensemble-3d.png` });
  // add a shirt to the ensemble from inside the app and take the buba off (three garments drape, as above); then undo
  await page.selectOption('[data-testid=add-part]', 'shirt');
  const ensAdd = await H(() => window.__waitFor(() => ({ tabs: [...document.querySelectorAll('.part-tabs .part-tab')].map((b) => b.textContent), garment: window.__scarcies.getPattern().garment }), (x) => x.garment === 'shirt'));
  check('Ensemble: a shirt added from the tabs gets its own tab and opens on the cutting mat', ensAdd.tabs.length === 4 && ensAdd.garment === 'shirt', ensAdd);
  t = await simTime();
  await page.click('[data-testid=part-remove-buba]');
  await page.waitForTimeout(300);
  const ensRm = await H(() => ({ tabs: [...document.querySelectorAll('.part-tabs .part-tab')].map((b) => b.textContent), parts: window.__scarcies.getProject().parts.map((x) => x.id) }));
  const rmStats = await waitSettled(t);
  const rm3d = await H(() => window.__scarcies.garment().pieces.map((p) => p.id));
  check('Ensemble: with the buba taken off, the shirt drapes under the agbada with the sokoto, seams closed', ensRm.tabs.length === 3 && ensRm.parts.join() === 'sokoto,shirt' && rm3d.some((x) => x.startsWith('shirt:')) && !rm3d.some((x) => x.startsWith('buba:')) && rmStats.maxSeamGap < ENSEMBLE_GAP, { ensRm, pieces: rm3d, stats: rmStats });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  const ensUndo = await H(() => window.__scarcies.getProject().parts.map((x) => x.id));
  check('Ensemble: undo puts the buba back, over the shirt', ensUndo.join() === 'sokoto,shirt,buba', { ensUndo });

  // --- garment parts: a dress designed from a blank canvas, then an outfit ---
  await newFrom('blank');
  await page.waitForTimeout(400);
  const blank = await H(() => ({ empty: !!document.querySelector('[data-testid=empty-mat]'), pieces: window.__scarcies.getPattern().pieces.length }));
  check('Parts: the blank canvas opens with no pieces and offers starting parts', blank.empty && blank.pieces === 0, blank);
  await page.click('[data-testid=start-dress]');
  await page.click('[data-testid=open-parts]');
  await page.click('[data-testid=part-neck-sweetheart]');
  await page.click('[data-testid=part-sl-puff]');
  await page.click('button[aria-label="Close parts"]');
  const dress = await H(() => window.__waitFor(() => window.__scarcies.getPattern().pieces.map((p) => p.id), (x) => x.includes('sleeve#R')));
  const dressSeams = await H(() => document.querySelector('[data-testid=seam-check]').textContent);
  // the empty mat's simulation never settles (nothing to sew), so wait for the dress's own drape to settle
  await page.waitForTimeout(1500);
  const dressStats = await waitSettled();
  check('Parts: bodice, skirt, sweetheart neck and puff sleeves snapped on from the blank canvas, seams match and it drapes', dress.includes('skirtFront') && dress.includes('front') && /seams match/.test(dressSeams) && dressStats.maxSeamGap < 6, { dress, dressSeams, stats: dressStats });
  await page.screenshot({ path: `${OUT}/parts-dress.png` });
  await newFrom('outfit:senator');
  const senator = await H(() => window.__waitFor(() => ({ pieces: window.__scarcies.getPattern().pieces.map((p) => p.id), parts: (window.__scarcies.getProject().parts ?? []).map((x) => x.id) }), (x) => x.pieces.includes('collar')));
  check('Parts: the senator outfit starts with collar, placket, cuffs and pocket, worn with sokoto', ['collar', 'placket', 'cuff#R', 'pocket'].every((x) => senator.pieces.includes(x)) && senator.parts.includes('sokoto'), senator);

  const senApplied = await H(() => window.__waitFor(() => window.__scarcies.applied(), (x) => x.includes('pocket')));
  check('3D: the senator chest pocket and placket strips are shown on the draped front', ['pocket', 'placket'].every((x) => senApplied.includes(x)), { senApplied });
  await newFrom('outfit:kaftan-placket');
  const filaApplied = await H(() => window.__waitFor(() => window.__scarcies.applied(), (x) => x.includes('filaBand')));
  check('3D: the kaftan outfit shows its fila on the head and its placket on the front', ['filaBand', 'filaCrown', 'placket'].every((x) => filaApplied.includes(x)), { filaApplied });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/parts-kaftan-fila-3d.png` });
  t = await simTime();
  await newFrom('outfit:kaba-peplum');
  const kp = await H(() => window.__waitFor(() => window.__scarcies.getPattern().pieces.map((p) => p.id), (x) => x.includes('peplumFront')));
  const kpStats = await waitSettled(t);
  const kp3d = await H(() => window.__scarcies.garment().pieces.map((p) => p.id));
  check('Parts: kaba with peplum has a peplum, sleeve ruffles and a gele; it drapes with the peplum and ruffles, the gele is cut only', ['peplumFront', 'peplumBack', 'sleeveRuffle#R', 'gele', 'wrapper'].every((x) => kp.includes(x)) && kp3d.includes('peplumFront') && kp3d.includes('sleeveRuffle#R') && !kp3d.includes('gele') && kpStats.maxSeamGap < 10, { kp, kp3d, stats: kpStats });
  await page.screenshot({ path: `${OUT}/parts-kaba-peplum.png` });
  // --- app chrome: menus, command palette, workflow stages, shortcuts ---
  await page.click('[data-testid=menu-view]');
  const viewMenu = await page.locator('[role=menu] [role^=menuitem]').allInnerTexts();
  await page.keyboard.press('Escape');
  check('Menu bar: View lists the four workflow stages and the panels, with their shortcuts', viewMenu.some((x) => /Fit workspace\s*Ctrl\+3/.test(x)) && viewMenu.some((x) => /Layers/.test(x)) && viewMenu.some((x) => /Panel dock/.test(x)), { viewMenu });
  await page.keyboard.press('Alt+t');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const altTool = await H(() => document.querySelector('.rail button.on')?.getAttribute('data-testid'));
  check('Menu bar: Alt+T opens Tools from the keyboard and Enter picks the tool', altTool === 'tool-point', { altTool });
  await page.click('[data-testid=open-palette]');
  await page.fill('[data-testid=palette-input]', 'new iro buba');
  const palHits = await page.locator('.palette-item b').allInnerTexts();
  await page.keyboard.press('Enter');
  const palGarment = await H(() => window.__waitFor(() => window.__scarcies.getPattern().garment, (g) => g === 'iro-buba'));
  check('Command palette: typing "new iro buba" finds the template and Enter starts it', palHits[0] === 'New iro and buba' && palGarment === 'iro-buba', { palHits: palHits.slice(0, 3), palGarment });
  await page.keyboard.press('Control+k');
  await page.fill('[data-testid=palette-input]', 'waist');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid')?.startsWith('m-'), null, { timeout: 2000 }).catch(() => {});
  const focusM = await H(() => ({ stage: document.querySelector('.stage.on')?.getAttribute('data-testid'), focused: document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') }));
  check('Command palette: a measurement opens the Measure stage with its field ready to type', focusM.stage === 'stage-measure' && focusM.focused === 'm-waist', focusM);
  await page.locator('[data-testid=m-waist] input, input[data-testid=m-waist]').first().press('Escape');
  // --- the rest of the measurement book: an optional round, its estimate, the avatar and the fit check ---
  await page.keyboard.press('Control+k');
  await page.fill('[data-testid=palette-input]', 'round sleeve');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'm-bicep', null, { timeout: 2000 }).catch(() => {});
  const bic = page.locator('input[data-testid=m-bicep]');
  const bic0 = await H(() => { const el = document.querySelector('input[data-testid=m-bicep]'); return { focused: document.activeElement === el, value: el?.value, ph: el?.placeholder, open: !!el?.closest('details[open]') }; });
  await bic.fill('56');
  await bic.press('Enter');
  const bic1 = await H(() => window.__waitFor(() => ({ m: window.__scarcies.getProject().client.measurements.bicep, ra: window.__scarcies.body().limbs.find((c) => c.name === 'upperArmR').ra, note: document.querySelector('[data-testid=fit-notes]')?.innerText ?? '' }), (r) => r.m === 560 && Math.abs(r.ra * 2 * Math.PI - 560) < 0.5)); // the avatar follows after the 3D debounce
  await page.screenshot({ path: `${OUT}/measurement-book.png` });
  await bic.fill('');
  await bic.press('Enter');
  const bic2 = await H(() => window.__waitFor(() => ({ has: 'bicep' in window.__scarcies.getProject().client.measurements, note: !!document.querySelector('[data-testid=fit-notes]') }), (r) => !r.has));
  check('Measurement book: the palette opens Round sleeve in its group, empty with the estimate shown; typed, it sizes the arm and checks the sleeve; cleared, it is estimated again',
    bic0.focused && bic0.open && bic0.value === '' && /≈/.test(bic0.ph) && Math.abs(bic1.ra * 2 * Math.PI - 560) < 0.5 && /tight on a 56\.0 cm upper arm/.test(bic1.note) && !bic2.has && !bic2.note,
    { bic0, bic1, bic2 });
  await bic.press('Escape');
  await page.click('.mat-wrap', { position: { x: 5, y: 300 } });
  await page.keyboard.press('Control+3');
  await page.waitForTimeout(600); // the columns slide to the new layout
  const fitWs = await H(() => ({ cls: document.querySelector('[data-testid=studio]').className, mirrorW: document.querySelector('.dock.mirror').getBoundingClientRect().width, tool: document.querySelector('.rail button.on')?.getAttribute('data-testid') }));
  check('Stages: Ctrl+3 opens the Fit workspace with a bigger mirror and Fit Warp', fitWs.cls.includes('stage-fit') && fitWs.mirrorW > 450 && fitWs.tool === 'tool-warp', fitWs);
  await page.keyboard.press('Tab');
  const focusOn = await H(() => ({ dock: getComputedStyle(document.querySelector('.dockcol')).display, mat: document.querySelector('.table').getBoundingClientRect().width }));
  await page.keyboard.press('Tab');
  const focusOff = await H(() => getComputedStyle(document.querySelector('.dockcol')).display);
  check('View: Tab hides the panel dock so the cutting mat fills the window, and shows it again', focusOn.dock === 'none' && focusOn.mat > 1450 && focusOff !== 'none', { ...focusOn, focusOff });
  await page.keyboard.press('F1');
  const sheet = await page.locator('[data-testid=shortcut-sheet] .sheet-row').count();
  await page.keyboard.press('Escape');
  check('Help: F1 shows the keyboard shortcut sheet', sheet > 15, { rows: sheet });
  await page.keyboard.press('Control+2');
  await page.keyboard.press('Control+k');
  await page.fill('[data-testid=palette-input]', 'mirror floating');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid=float-mirror] canvas');
  const floatM = await H(() => !!document.querySelector('[data-testid=float-mirror] .dock.mirror canvas'));
  check('Panels: in the Design stage the fitting mirror floats over the cutting mat', floatM, { floatM });
  await page.click('[data-testid=panels-collapse]');
  await page.click('[data-testid=strip-layers]');
  await page.waitForTimeout(400);
  const fly = await H(() => ({ dockX: document.querySelector('.dockcol').getBoundingClientRect().x, layersVisible: document.querySelector('.dock.layers').getBoundingClientRect().width > 200, w: innerWidth, mat: document.querySelector('.table').getBoundingClientRect().width }));
  await page.click('[data-testid=strip-layers]');
  await page.click('[data-testid=panels-collapse]');
  check('Panels: collapsed to icons the mat widens, and the Layers panel slides out from the strip', fly.layersVisible && fly.dockX > fly.w - 400 && fly.dockX < fly.w - 250 && fly.mat > 1450, fly);
  const popPromise = context.waitForEvent('page');
  await page.click('[data-testid=mirror-popout]');
  const pop = await popPromise;
  await pop.waitForSelector('.dock.mirror canvas');
  // the popped-out mirror is a new 3D view: its drape counts generations from the start again
  const popStats = await waitSettled(-1);
  await pop.close();
  await page.waitForSelector('[data-testid=float-mirror] canvas');
  check('Panels: the mirror pops out to its own window, drapes there, and comes back when that window closes', popStats.phase === 'settled', { phase: popStats.phase });
  await page.screenshot({ path: `${OUT}/app-chrome.png` });
  // --- learning: Learn panel, a lesson that checks the student's work, glossary terms, Beginner mode ---
  await page.keyboard.press('Control+2');
  await page.keyboard.press('Control+Shift+L');
  await page.waitForSelector('[data-testid=learn-panel]');
  await page.click('[data-testid=lesson-allowances]');
  const needsKaftan = await page.locator('[data-testid=lesson-practice]').count();
  await page.click('[data-testid=lesson-practice-open]');
  await skipSave();
  const practiceG = await H(() => window.__waitFor(() => window.__scarcies.getPattern().garment, (g) => g === 'kaftan'));
  await page.click('[data-testid=step-show]');
  await page.waitForSelector('[data-testid=step-1].now');
  const sa = page.locator('.inspector label.field', { hasText: 'Seam allowance' }).locator('input');
  await sa.fill('1');
  await sa.press('Enter');
  await page.waitForSelector('[data-testid=step-2].now', { timeout: 5000 }).catch(() => {});
  const lesson = await H(() => ({ s0: document.querySelector('[data-testid=step-0]')?.className, s1: document.querySelector('[data-testid=step-1]')?.className, s2: document.querySelector('[data-testid=step-2]')?.className }));
  check('Learn: a lesson offers a practice kaftan, then ticks each step off from the student\'s own edits (seam allowance 1 cm)', needsKaftan === 1 && practiceG === 'kaftan' && /done/.test(lesson.s0) && /done/.test(lesson.s1) && /now/.test(lesson.s2), { needsKaftan, practiceG, lesson });
  await page.screenshot({ path: `${OUT}/learn-lesson.png` });
  await page.locator('.inspector .term', { hasText: 'Hem allowance' }).first().click();
  await page.waitForSelector('[data-term-entry=hem-allowance].open');
  const gl = await H(() => ({ tab: document.querySelector('[data-testid=learn-tab-glossary]')?.getAttribute('aria-selected'), text: document.querySelector('[data-term-entry=hem-allowance]')?.textContent ?? '', terms: document.querySelectorAll('.inspector .term').length }));
  check('Learn: tailoring words in field labels are underlined; clicking one opens its glossary entry', gl.tab === 'true' && /turned up|folded up/.test(gl.text) && gl.terms >= 8, gl);
  const tools = () => H(() => Array.from(document.querySelectorAll('.rail [data-testid^=tool-]')).map((b) => b.getAttribute('data-testid').slice(5)));
  await page.click('[data-testid=tool-reshape]'); // the tool in use always stays on the rail
  const proTools = await tools();
  await page.click('[data-testid=mode-beginner]');
  const beginTools = await tools();
  await page.click('[data-testid=rail-more]');
  const moreTools = await tools();
  await page.click('[data-testid=rail-more]');
  await page.click('[data-testid=mode-pro]');
  check('Learn: Beginner mode keeps the main tools on the rail, More… shows the rest, Pro shows them all', proTools.length === 13 && beginTools.length === 9 && !beginTools.includes('pen') && beginTools.includes('draw') && moreTools.length === 13 && (await tools()).length === 13, { proTools, beginTools, moreTools });
  // practice exercise: start one, check the work, fix it, mark it, and save the worksheet PDF
  await page.click('[data-testid=learn-tab-practice]');
  await page.fill('[data-testid=student-name]', 'Ama Test');
  await page.fill('[data-testid=student-group]', 'Year 1');
  await page.click('[data-testid=exercise-ex-ease]');
  await skipSave();
  await page.waitForSelector('[data-testid=assignment]');
  await page.click('[data-testid=check-work]');
  const exBefore = await page.locator("[data-testid=assignment] .checks li.ok").count();
  await page.click('[data-testid=stage-design]').catch(() => {});
  await H(() => window.__scarcies.setProject((p) => ((p.garment.chestEase = 240), (p.garment.length = 1200), p)));
  await page.waitForTimeout(300);
  const exAfter = await H(() => ({ ok: document.querySelectorAll('[data-testid=assignment] .checks li.ok').length, all: document.querySelectorAll('[data-testid=assignment] .checks li').length, score: document.querySelector('[data-testid=score]')?.textContent ?? '', who: document.querySelector('[data-testid=student-name]')?.value }));
  const wsDl = page.waitForEvent('download');
  await page.click('[data-testid=worksheet]');
  const ws = await wsDl;
  const wsPath = `${OUT}/student-worksheet.pdf`;
  await ws.saveAs(wsPath);
  const wsHead = readFileSync(wsPath).subarray(0, 5).toString();
  check('Practice: an exercise is marked from the student\'s work (1 of 3 at the start, 3 of 3 when solved) and the worksheet PDF saves', exBefore === 1 && exAfter.ok === 3 && exAfter.all === 3 && /3 of 3/.test(exAfter.score) && exAfter.who === 'Ama Test' && wsHead === '%PDF-' && ws.suggestedFilename().includes('Ama Test'), { exBefore, exAfter, file: ws.suggestedFilename(), wsHead });
  await page.screenshot({ path: `${OUT}/learn-practice.png` });
  await page.keyboard.press('Control+Shift+L');
  check('Learn: Ctrl+Shift+L closes the Learn panel again', (await page.locator('[data-testid=learn-panel]').count()) === 0, {});
  // --- realistic mannequins: pick a body type, skin tone and hair; the garment drapes on that body ---
  await page.click('[data-testid=stage-measure]');
  await page.waitForSelector('[data-testid=mannequin-panel]');
  const genMq = (await H(() => window.__scarcies.simStats()))?.generation ?? 0;
  await page.selectOption('[data-testid=mq-figure]', 'f-curvy');
  await page.click('[data-testid=mq-skin-umber]');
  await page.selectOption('[data-testid=mq-hair]', 'puff');
  const mqStats = await waitSettled(genMq);
  const mqBody = await H(() => {
    const b = window.__scarcies.body();
    const p = window.__scarcies.getProject();
    return { surface: !!b.surface, verts: b.surface ? b.surface.positions.length / 3 : 0, figure: p.avatar.figure, skin: p.avatar.skin, hair: p.avatar.hair };
  });
  check('Mannequin: a curvy woman with umber skin and a puff, sized from the measurements; the kaftan drapes on her surface', mqStats.phase === 'settled' && mqStats.maxPenetration < 2 && mqBody.surface && mqBody.verts > 10000 && mqBody.figure === 'f-curvy' && mqBody.skin === 'umber' && mqBody.hair === 'puff', { phase: mqStats.phase, pen: mqStats.maxPenetration, ...mqBody });
  await page.screenshot({ path: `${OUT}/mannequin-curvy.png` });
  // --- poses: hands down; the sewn kaftan goes with the figure (same drape, not sewn again) ---
  const widthNow = () => H(() => { const P = window.__scarcies.garment().positions; let w = 0; for (let i = 0; i < P.length; i += 3) w = Math.max(w, Math.abs(P[i])); return w; });
  const outWidth = await widthNow();
  const genPose = (await H(() => window.__scarcies.simStats()))?.generation ?? 0;
  await page.selectOption('[data-testid=mirror-pose]', 'down');
  let poseSeen = false;
  let poseStats = null;
  for (const t0 = Date.now(); Date.now() - t0 < SETTLE_TIMEOUT; ) {
    const s = await H(() => window.__scarcies.simStats());
    if (s?.posing) poseSeen = true;
    if (poseSeen && s && !s.posing && s.phase === 'settled') { poseStats = s; break; }
    await page.waitForTimeout(300);
  }
  const downWidth = await widthNow();
  check('Poses: hands down moves the curvy mannequin and the kaftan with her (sleeves come in to her sides), without sewing again', poseStats && poseStats.generation === genPose && poseStats.maxPenetration < 3 && downWidth < outWidth - 150 && (await H(() => window.__scarcies.getProject().avatar.pose)) === 'down', { outWidth: Math.round(outWidth), downWidth: Math.round(downWidth), pen: poseStats?.maxPenetration, gen: [genPose, poseStats?.generation] });
  await page.screenshot({ path: `${OUT}/mannequin-hands-down.png` });
  // --- cloth tools: stretch and ease maps, test check, pulling the cloth, drape again, seam lengths ---
  await page.selectOption('[data-testid=mirror-cloth-view]', 'stretch');
  await page.waitForTimeout(800);
  const legendStretch = await H(() => document.querySelector('[data-testid=map-legend]')?.textContent ?? '');
  await page.screenshot({ path: `${OUT}/cloth-stretch-map.png` });
  await page.selectOption('[data-testid=mirror-cloth-view]', 'ease');
  await page.waitForTimeout(800);
  const legendEase = await H(() => document.querySelector('[data-testid=map-legend]')?.textContent ?? '');
  await page.screenshot({ path: `${OUT}/cloth-ease-map.png` });
  await page.selectOption('[data-testid=mirror-cloth-view]', 'check');
  await page.waitForTimeout(500);
  check('Cloth views: stretch and ease maps show their scales, and the test check can be laid on the cloth', /Stretch/.test(legendStretch) && /Room to the body/.test(legendEase) && (await page.locator('.check-note').count()) === 1, { legendStretch, legendEase });
  await page.click('[data-testid=mirror-pull]');
  const pullBefore = await H(() => window.__scarcies.garment().positions);
  const mirrorBox = await page.locator('[data-testid=mirror] .fitting-host canvas').boundingBox();
  let clothPulled = false;
  // look for the garment under the hand, down the middle of the mirror
  for (const fy of [0.55, 0.5, 0.6, 0.45, 0.65, 0.4]) {
    const from = [mirrorBox.width * 0.5, mirrorBox.height * fy];
    clothPulled = await H(([from, to]) => window.__scarcies.pullCloth(from, to, 800), [from, [from[0] + mirrorBox.width * 0.18, from[1] - mirrorBox.height * 0.05]]);
    if (clothPulled) break;
  }
  const pullDuring = await H(() => window.__scarcies.garment().positions);
  let pullMoved = 0;
  for (let i = 0; i < pullBefore.length; i += 3) pullMoved = Math.max(pullMoved, Math.hypot(pullDuring[i] - pullBefore[i], pullDuring[i + 1] - pullBefore[i + 1], pullDuring[i + 2] - pullBefore[i + 2]));
  await page.screenshot({ path: `${OUT}/cloth-pulled-check.png` });
  const genResew = (await H(() => window.__scarcies.simStats()))?.generation ?? 0;
  await page.click('[data-testid=mirror-resew]');
  const resewStats = await waitSettled(genResew);
  check('Pull cloth: pressing on the garment and dragging moves the fabric; Drape again sews it on afresh and it settles', clothPulled && pullMoved > 40 && resewStats.phase === 'settled' && resewStats.maxPenetration < 3, { pulled: clothPulled, moved: Math.round(pullMoved), pen: resewStats.maxPenetration });
  await page.click('[data-testid=mirror-pull]');
  await page.selectOption('[data-testid=mirror-cloth-view]', 'print');
  await page.click('[data-testid=menu-view]');
  await page.click('[data-testid="cmd-view.seamLengths"]');
  await page.waitForTimeout(300);
  const seamLabels = await H(() => ({ groups: document.querySelectorAll('[data-testid^=seam-lengths-]').length, ok: document.querySelectorAll('.seam-len.ok').length, bad: document.querySelectorAll('.seam-len.bad').length }));
  await page.screenshot({ path: `${OUT}/seam-lengths.png` });
  check('Seam lengths: every piece on the mat shows its edge lengths, and the kaftan seams all match their partners', seamLabels.groups > 2 && seamLabels.ok > 4 && seamLabels.bad === 0, seamLabels);
  await page.click('[data-testid=menu-view]');
  await page.click('[data-testid="cmd-view.seamLengths"]');
  // --- texture layers: a piece's stack of prints, dyes, topstitching, motifs and trims, edited from the mirror ---
  const TX = '[data-testid=mirror-textures] ';
  await page.click('[data-testid=mirror-tex]');
  await page.selectOption(`${TX}[data-testid=mirror-tex-piece]`, 'front');
  const texBefore = await frontPixels();
  await page.click(`${TX}[data-testid=tex-add-colour]`);
  await page.fill(`${TX}[data-testid=tex-colour]`, '#c0392b');
  await page.click(`${TX}[data-testid=mirror-tex-back]`);
  await page.click(`${TX}[data-testid=tex-add-print]`);
  await page.check(`${TX}[data-testid=tex-band]`);
  await page.click(`${TX}[data-testid=mirror-tex-back]`);
  await page.click(`${TX}[data-testid=tex-add-stitch]`);
  await page.click(`${TX}[data-testid=mirror-tex-back]`);
  await page.waitForTimeout(1200);
  const texLayers = await H(() => window.__scarcies.getProject().textureLayers.map((l) => ({ id: l.id, kind: l.kind, band: !!l.band, colour: l.colour })));
  const texOrder = await H(() => [...document.querySelectorAll('[data-testid=mirror-textures] [data-testid^=tex-row-]')].map((e) => e.dataset.testid.slice(8)));
  const texAfter = await frontPixels();
  let texChanged = 0;
  for (let i = 0; i < texBefore.data.length; i += 4) if (Math.abs(texBefore.data[i] - texAfter.data[i]) + Math.abs(texBefore.data[i + 2] - texAfter.data[i + 2]) > 60) texChanged++;
  const texBaked = await H(() => window.__scarcies.baked('front'));
  await page.screenshot({ path: `${OUT}/texture-layers.png` });
  check('Texture layers: a dye, a border print and topstitching on the front show on the garment in the mirror, the stitching with relief and shine', texLayers.length === 3 && texLayers[0].colour === '#c0392b' && texLayers[1].band && texChanged > 3000 && texBaked?.relief && texBaked?.rough && texOrder[0] === texLayers[2].id, { texLayers, texOrder, texChanged, texBaked });
  // the stitching to the bottom of the stack, then click the garment to pick a piece
  const stitchId = texLayers[2].id;
  for (let k = 0; k < 6; k++) {
    const btn = page.locator(`${TX}[data-testid=tex-down-${stitchId}]`);
    if (await btn.isDisabled()) break;
    await btn.click();
  }
  const orderAfter = await H(() => window.__scarcies.getProject().layerOrder.front);
  await page.click('[data-testid=mirror-tex]');
  const texBox = await page.locator('[data-testid=mirror] .fitting-host canvas').boundingBox();
  let pickedPiece = null;
  for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.6], [0.48, 0.42], [0.52, 0.7]]) {
    await page.mouse.click(texBox.x + texBox.width * fx, texBox.y + texBox.height * fy);
    await page.waitForTimeout(300);
    pickedPiece = await H(() => document.querySelector('[data-testid=mirror-tex-piece]')?.value ?? null);
    if (pickedPiece) break;
  }
  await page.click(`${TX}[data-testid=tex-pick-${stitchId}]`);
  await page.click(`${TX}[data-testid=tex-delete]`);
  const texLeft = await H(() => window.__scarcies.getProject().textureLayers.length);
  check('Texture layers: reorder moves the stitching to just above the fabric, a click on the garment opens its piece, and a layer can be deleted', orderAfter[0] === stitchId && ['front', 'back'].includes(pickedPiece) && texLeft === 2, { orderAfter, pickedPiece, texLeft });
  await page.click('[data-testid=mirror-tex]');
  // --- client book, and the fabric and price calculator ---
  await page.click('[data-testid=menu-view]');
  await page.click('[data-testid="cmd-stage.measure"]');
  await page.click('[data-testid=cb-save]');
  await page.click('[data-testid=cb-open]');
  await page.fill('[data-testid=cb-phone]', '+232 76 123 456');
  await page.click('[data-testid=cb-add-order]');
  await page.fill('[data-testid=cb-order-due]', '2030-01-15');
  await page.fill('[data-testid=cb-order-price]', '800');
  await page.fill('[data-testid=cb-pay-amount]', '300');
  await page.click('[data-testid=cb-pay-add]');
  const owes = await page.textContent('.cb-order .cb-money');
  await page.click('[data-testid=cb-view-due]');
  const dueRows = await page.locator('[data-testid=cb-due] tbody tr').count();
  await page.screenshot({ path: `${OUT}/client-book-due.png` });
  await page.click('[data-testid=cb-due] tbody tr');
  await page.click('[data-testid=cb-order-quote]');
  await page.waitForSelector('[data-testid=quote-dialog]');
  const buy45 = await page.textContent('[data-testid=quote-buy]');
  await page.fill('[data-testid=quote-fabric-price]', '40');
  await page.fill('[data-testid=quote-rate]', '25');
  await page.selectOption('[data-testid=quote-width]', '1524');
  const buy60 = await page.textContent('[data-testid=quote-buy]');
  const quoteTotal = Number((await page.textContent('[data-testid=quote-total]')).replace(/[^\d.]/g, ''));
  await page.screenshot({ path: `${OUT}/fabric-and-price.png` });
  await page.click('[data-testid=quote-save]');
  await page.click('[data-testid=menu-clients]');
  await page.click('[data-testid="cmd-clients.book"]');
  await page.waitForTimeout(800); // the book is written to this computer shortly after a change
  const book = await H(() => JSON.parse(window.__scarcies.stored('scarcies-studio.clients.v1')));
  const order = book?.clients?.[0]?.orders?.[0];
  const yd = (t) => Number(/Buy ([\d.]+) yd/.exec(t)?.[1] ?? NaN);
  check('Client book: the client is saved with phone and an order; payments leave a balance; the order shows under Orders due; the fabric and price calculator puts its price on the order',
    book?.clients?.length === 1 && book.clients[0].phone === '+232 76 123 456' && /owes Le 500/.test(owes) && dueRows === 1 && yd(buy45) >= 3 && yd(buy45) <= 5 && yd(buy60) < yd(buy45) && quoteTotal > 0 && order?.price === quoteTotal && order?.quote?.length > 3 && (await H(() => window.__scarcies.getProject().client.bookId)) === book.clients[0].id,
    { owes, dueRows, buy45, buy60, quoteTotal, orderPrice: order?.price });
  await page.keyboard.press('Escape');
  // --- your own pieces: a dress drawn on a blank canvas, cut, sewn and draped, no library parts ---
  await newFrom('blank');
  await page.click('[data-testid=start-draw]');
  // a floating mirror would cover the right-hand piece: hide it while sewing
  if (await page.locator('[data-testid=float-mirror]').count()) await page.click('[data-testid=float-mirror] button[aria-label="Hide the mirror"]').catch(() => {});
  await page.waitForTimeout(300);
  const matXY = (x, y) => H(([x, y]) => {
    const g = document.querySelector('[data-testid=cutting-mat] svg > g[transform]');
    const m = g.getAttribute('transform').match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/);
    const r = document.querySelector('[data-testid=cutting-mat] svg').getBoundingClientRect();
    return [r.left + +m[1] + x * +m[3], r.top + +m[2] + y * +m[3]];
  }, [x, y]);
  const G0 = { x: 650, y: 160 };
  const dressPts = [[-80, 0], [-190, 40], [-180, 230], [-330, 1050], [330, 1050], [180, 230], [190, 40], [80, 0], [0, 120]];
  for (const [x, y] of [...dressPts, dressPts[0]]) {
    const [sx, sy] = await matXY(G0.x + x, G0.y + y);
    await page.mouse.click(sx, sy);
    await page.waitForTimeout(40);
  }
  await page.waitForSelector('[data-testid=drawn-inspector]');
  await page.click('[data-testid=drawn-copy-back]');
  await page.waitForTimeout(200);
  const drawn0 = await H(() => window.__scarcies.getProject().drawn);
  const dxBack = drawn0.pieces[1].nodes[0].x - drawn0.pieces[0].nodes[0].x;
  await page.click('[data-testid=tool-sew]');
  for (const [i, j] of [[0, 1], [2, 3], [4, 5], [6, 7]]) {
    const mx = (dressPts[i][0] + dressPts[j][0]) / 2, my = (dressPts[i][1] + dressPts[j][1]) / 2;
    let [sx, sy] = await matXY(G0.x + mx, G0.y + my);
    await page.mouse.click(sx, sy);
    await page.waitForTimeout(60);
    [sx, sy] = await matXY(G0.x + dxBack + mx, G0.y + my);
    await page.mouse.click(sx, sy);
    await page.waitForTimeout(100);
  }
  const ownPattern = await H(() => {
    const p = window.__scarcies.getPattern();
    return { pieces: p.pieces.length, drawn: p.pieces.filter((x) => x.drawn).length, seams: p.seams.length };
  });
  const ownSeams = await page.textContent('[data-testid=stage-design]');
  await page.screenshot({ path: `${OUT}/own-pieces-sewn.png` });
  // the re-drape after the last seam starts a moment later (it waits for editing to pause)
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+3');
  const ownStats = await waitSettled();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/own-pieces-draped.png` });
  check('Own pieces: a dress front drawn with the pen on a blank canvas, copied for the back and sewn at shoulders and sides drapes on the mannequin with no library parts',
    ownPattern.pieces === 2 && ownPattern.drawn === 2 && ownPattern.seams === 4 && /4 seams match/.test(ownSeams) && ownStats.phase === 'settled' && ownStats.maxSeamGap < 10 && ownStats.maxPenetration < 3,
    { ownPattern, ownSeams, gap: ownStats.maxSeamGap, pen: ownStats.maxPenetration });
  // scissors: cut the front at the waist into a bodice and a skirt
  await page.keyboard.press('Control+2');
  await page.click('[data-testid=tool-scissors]');
  {
    const [ax, ay] = await matXY(G0.x - 450, G0.y + 420);
    const [bx, by] = await matXY(G0.x + 450, G0.y + 430);
    await page.mouse.move(ax, ay);
    await page.mouse.down();
    for (let k = 1; k <= 20; k++) await page.mouse.move(ax + ((bx - ax) * k) / 20, ay + ((by - ay) * k) / 20);
    await page.mouse.up();
  }
  await page.waitForTimeout(300);
  const afterCut = await H(() => {
    const d = window.__scarcies.getProject().drawn;
    return { pieces: d.pieces.map((p) => p.name), seams: d.seams.length };
  });
  await page.screenshot({ path: `${OUT}/own-pieces-cut.png` });
  check('Scissors: a stroke across the drawn front cuts it into two pieces; its seams stay on the half they belong to',
    afterCut.pieces.length === 3 && afterCut.pieces.some((n) => / top$/.test(n)) && afterCut.pieces.some((n) => / bottom$/.test(n)) && afterCut.seams === 4, afterCut);
  // --- the sketchbook: draw over a croquis, fill with a print ---
  await page.click('[data-testid=stage-sketch]');
  await page.waitForSelector('[data-testid=sketchbook]');
  const pageXY = (x, y) => H(([x, y]) => { const r = document.querySelector('.sk-paper').getBoundingClientRect(); return [r.left + (x * r.width) / 1200, r.top + (y * r.height) / 1700]; }, [x, y]);
  await page.click('[data-testid=sk-ink]');
  await page.click('[data-testid="sk-layer-Lines"]');
  await page.click('[data-testid=sk-symmetry]');
  {
    const pts = [[530, 300], [450, 330], [470, 520], [490, 640], [300, 1150], [600, 1180]];
    let [x, y] = await pageXY(...pts[0]);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++)
      for (let t = 1; t <= 10; t++) {
        [x, y] = await pageXY(pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * t) / 10, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * t) / 10);
        await page.mouse.move(x, y);
      }
    await page.mouse.up();
    [x, y] = await pageXY(530, 300);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let t = 1; t <= 10; t++) {
      [x, y] = await pageXY(530 + 7 * t, 300 + 10 * t);
      await page.mouse.move(x, y);
    }
    await page.mouse.up();
  }
  await page.click('[data-testid=sk-symmetry]');
  await page.click('[data-testid="sk-layer-Colour"]');
  await page.click('[data-testid=sk-fill]');
  await page.locator('[data-testid^=sk-print-]').first().click();
  {
    const [x, y] = await pageXY(600, 800);
    await page.mouse.click(x, y);
  }
  await page.waitForTimeout(1200);
  const sketchState = await H(() => {
    const sk = window.__scarcies.getProject().sketches;
    const fill = document.querySelector('[data-testid="sk-layer-canvas-Colour"]').getContext('2d').getImageData(0, 0, 1200, 1700).data;
    let filled = 0;
    for (let i = 3; i < fill.length; i += 4) if (fill[i] > 0) filled++;
    return { pages: sk?.pages.length, lines: (sk?.pages[0].layers.find((l) => l.name === 'Lines')?.png ?? '').length, filled: filled / (1200 * 1700), figure: !!document.querySelector('[data-testid=sk-figure-art]') };
  });
  await page.screenshot({ path: `${OUT}/sketchbook.png` });
  check('Sketch: ink lines drawn with Mirror over the fashion figure, and a print filled inside them, are kept in the project',
    sketchState.pages === 1 && sketchState.lines > 2000 && sketchState.filled > 0.05 && sketchState.filled < 0.5 && sketchState.figure, sketchState);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  const unfilled = await H(() => {
    const d = document.querySelector('[data-testid="sk-layer-canvas-Colour"]').getContext('2d').getImageData(0, 0, 1200, 1700).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  check('Sketch: Ctrl+Z takes the fill back off', unfilled === 0, { unfilled });
  // a stroke made just before leaving Sketch is kept
  const colourPng = () => H(() => (window.__scarcies.getProject().sketches?.pages[0].layers.find((l) => l.name === 'Colour')?.png ?? '').length);
  await page.waitForTimeout(700);
  const pngBefore = await colourPng();
  await page.click('[data-testid=sk-marker]');
  {
    let [x, y] = await pageXY(200, 1400);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let t = 1; t <= 8; t++) {
      [x, y] = await pageXY(200 + 80 * t, 1400);
      await page.mouse.move(x, y);
    }
    await page.mouse.up();
  }
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(200);
  const pngAfter = await colourPng();
  check('Sketch: a stroke made just before leaving is saved', pngAfter !== pngBefore && pngAfter > 0, { pngBefore, pngAfter });

  // Grade sizes: the design in S to XXL at once, nested, every seam still meeting
  await page.keyboard.press('Escape');
  await page.click('[data-testid=menu-garment]');
  await page.click('[data-testid="cmd-garment.grade"]');
  await page.waitForSelector('[data-testid=grade-dialog]');
  const gradeCols = await page.locator('[data-testid=grade-body-table] thead th').count();
  const nestLoops = await page.locator('[data-testid=grade-nest] path').count();
  // grading never breaks a seam (any the design already has are told apart)
  const seamsOk = await page.locator('[data-testid=grade-seams-ok]').count();
  const widths = (await page.locator('[data-testid=grade-piece-table] tbody tr').first().locator('td').allTextContents()).slice(1).map((t) => parseFloat(t));
  await page.screenshot({ path: `${OUT}/grade-sizes.png` });
  await page.click('[data-testid=grade-size-3XL]');
  const gradeCols2 = await page.locator('[data-testid=grade-body-table] thead th').count();
  const [gradeDl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('[data-testid=grade-print-nest]')]);
  check('Grade sizes: S to XXL drafted at once, every size nested on the piece and growing, no seam broken by grading, 3XL can be added, the nest prints',
    gradeCols >= 6 && nestLoops >= 6 && seamsOk === 1 && widths.length >= 5 && widths.every((w, i) => i === 0 || w > widths[i - 1]) && gradeCols2 === gradeCols + 1 && /graded-nest\.pdf$/.test(gradeDl.suggestedFilename()),
    { gradeCols, gradeCols2, nestLoops, seamsOk, widths, file: gradeDl.suggestedFilename() });
  await page.keyboard.press('Escape');

  // Cutting room: a marker for a run of sizes through layers, bundles and tickets
  await page.click('[data-testid=menu-garment]');
  await page.click('[data-testid="cmd-garment.cut"]');
  await page.waitForSelector('[data-testid=cut-marker]');
  const oneLen = parseFloat((await page.textContent('[data-testid=cut-length]')) ?? '');
  await page.click('[data-testid=cut-more-M]');
  await page.click('[data-testid=cut-more-L]');
  await page.fill('[data-testid=cut-plies]', '12');
  await page.waitForFunction(() => /36 garments/.test(document.querySelector('[data-testid=cut-stats]')?.textContent ?? ''), null, { timeout: 30000 });
  const runLen = parseFloat((await page.textContent('[data-testid=cut-length]')) ?? '');
  const eff = parseFloat((await page.textContent('[data-testid=cut-efficiency]')) ?? '');
  const bundleRows = await page.locator('[data-testid=cut-bundles] tbody tr').count();
  await page.screenshot({ path: `${OUT}/cutting-room.png` });
  const [cutDl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('[data-testid=cut-print-all]')]);
  check('Cutting room: a marker for three garments is longer than for one, uses the cloth well, 12 layers make 36 garments in bundles, the cutting order and tickets print',
    oneLen > 0 && runLen > oneLen && eff >= 50 && bundleRows >= 6 && /cutting-order\.pdf$/.test(cutDl.suggestedFilename()),
    { oneLen, runLen, eff, bundleRows, file: cutDl.suggestedFilename() });
  await page.keyboard.press('Escape');

  // Workshop: the design becomes a job with its steps, given to an apprentice, cloth taken from stock, moved on the board
  // the blank drawn dress before this uses no cloth from stock, so start from a kaftan
  await newFrom('kaftan-classic');
  await page.click('[data-testid=menu-clients]');
  await page.click('[data-testid="cmd-clients.workshop"]');
  await page.waitForSelector('[data-testid=workshop]');
  await page.click('[data-testid=ws-tab-staff]');
  await page.fill('[data-testid=ws-staff-name]', 'Fatmata');
  await page.click('[data-testid=ws-staff-add]');
  await page.click('[data-testid=ws-tab-stock]');
  await page.click('[data-testid=ws-stock-add]');
  await page.fill('[data-testid=ws-stock-name]', 'Sunburst wax print');
  await page.fill('[data-testid=ws-stock-qty]', '12');
  await page.click('[data-testid=ws-stock-in]');
  await page.click('[data-testid=ws-tab-jobs]');
  await page.click('[data-testid=ws-new-job]');
  await page.waitForSelector('[data-testid=ws-job]');
  const steps = await page.locator('[data-testid=ws-steps] li').count();
  await page.selectOption('[data-testid=ws-assign]', { label: 'Fatmata (apprentice)' });
  await page.click('[data-testid=ws-issue]');
  await page.locator('[data-testid=ws-steps] li input[type=checkbox]').first().check();
  await page.waitForTimeout(200);
  const inSewing = await page.locator('[data-testid=ws-col-sewing] [data-testid=ws-card]').count();
  await page.screenshot({ path: `${OUT}/workshop-job.png` });
  await page.waitForTimeout(600);
  const wsData = await H(() => JSON.parse(localStorage.getItem('scarcies-studio.workshop.v1')));
  const wsJob = wsData?.jobs?.[wsData.jobs.length - 1];
  check('Workshop: the design becomes a job with its sewing steps, given to an apprentice, cloth taken from stock, the first step done moves it to sewing',
    steps >= 6 && inSewing >= 1 && wsJob?.assignee === wsData.staff[0]?.id && wsData.stock[0].qty < 12 && wsData.moves.some((m) => m.jobId === wsJob.id) && wsJob.ops[0].done === true,
    { steps, inSewing, stockLeft: wsData?.stock?.[0]?.qty, assignee: wsJob?.assignee });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // Collections: a mood board with a colour chip and a note, the design added to the line, a palette and colourways
  await page.click('[data-testid=menu-collections]');
  await page.click('[data-testid="cmd-collections.open"]');
  await page.waitForSelector('[data-testid=collections]');
  await page.click('[data-testid=col-new]');
  await page.fill('[data-testid=col-name]', 'Harmattan line');
  await page.click('[data-testid=col-add-colour]');
  await page.click('[data-testid=col-add-note]');
  await page.keyboard.type('Indigo and gold');
  await page.click('[data-testid=col-name]');
  await page.click('[data-testid=col-add-design]');
  await page.waitForSelector('[data-testid=col-look]');
  await page.click('[data-testid=col-tab-board]');
  const colItems = await page.locator('[data-testid=col-board] [data-testid^=col-it-]').count();
  await page.click('[data-testid=col-take-palette]');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=col-palette] .col-chip:not(.add)').length >= 2, null, { timeout: 10000 });
  await page.click('[data-testid=col-tab-line]');
  await page.click('[data-testid=col-ways]');
  await page.waitForTimeout(700);
  const colData = await H(() => JSON.parse(localStorage.getItem('scarcies-studio.collections.v1')));
  const colC = colData?.collections?.[colData.collections.length - 1];
  const colLook = colC?.looks?.[0];
  check('Collections: a mood board with a chip, a note and the design; the design is look 1 with its picture and cloth; palette and colourways from the board',
    colItems === 3 && colC?.name === 'Harmattan line' && colC.board.some((i) => i.kind === 'note' && i.text === 'Indigo and gold') && /^data:image/.test(colLook?.image ?? '') && colLook.fabrics.length >= 1 && colC.palette.length >= 2 && colLook.colourways.length >= 2,
    { colItems, palette: colC?.palette, looks: colC?.looks?.length, fabrics: colLook?.fabrics?.length, ways: colLook?.colourways?.length, hasImage: !!colLook?.image });
  // Lookbook: cover + one page per look + line sheet, A4, with the pictures; and a client sheet
  await page.click('[data-testid=col-lookbook]');
  await page.fill('[data-testid=col-studio]', 'Scarcies Couture');
  const dlBook = page.waitForEvent('download');
  await page.click('[data-testid=col-print-book]');
  const bookPath = `${OUT}/e2e-lookbook.pdf`;
  await (await dlBook).saveAs(bookPath);
  const lbPdf = readFileSync(bookPath).toString('latin1');
  const bookPages = [...lbPdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]) * 25.4 / 72, Number(m[2]) * 25.4 / 72]);
  await page.keyboard.press('Escape');
  await page.click('[data-testid=col-client-sheet]');
  await page.fill('[data-testid=col-client-name]', 'Aminata Conteh');
  const dlClient = page.waitForEvent('download');
  await page.click('[data-testid=col-client-print]');
  const clientPath = `${OUT}/e2e-client-sheet.pdf`;
  await (await dlClient).saveAs(clientPath);
  const clientPdf = readFileSync(clientPath).toString('latin1');
  check('Lookbook: cover, a page for the look and a line sheet on A4 with the pictures; a client sheet with the colourways to tick',
    bookPages.length === 3 && bookPages.every(([w, h]) => Math.abs(w - 210) < 0.01 && Math.abs(h - 297) < 0.01) && (lbPdf.match(/\/Subtype \/Image/g) ?? []).length >= 3 && lbPdf.includes('(Harmattan line)') && lbPdf.includes('(LINE SHEET)') && clientPdf.includes('(Prepared for Aminata Conteh)') && clientPdf.includes('(CHOOSE YOUR COLOURWAY)'),
    { pages: bookPages.length, images: (lbPdf.match(/\/Subtype \/Image/g) ?? []).length });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // Courses: start an exercise from a course, check the work, the mark shows on the course; a teacher's own course is kept
  await page.click('[data-testid=menu-help]');
  await page.click('[data-testid="cmd-help.courses"]');
  await page.waitForSelector('[data-testid=courses]');
  const crsCount = await page.locator('[data-testid=crs-course]').count();
  await page.locator('[data-testid=crs-start]').nth(1).click();
  await page.waitForTimeout(400);
  if (await page.locator('[data-testid=save-changes]').count()) await page.click('[data-testid=save-changes-discard]');
  await page.waitForSelector('[data-testid=assignment]');
  const crsExercise = await page.locator('[data-testid=assignment] h2').textContent();
  await page.click('[data-testid=check-work]');
  await page.keyboard.press('Control+Shift+U');
  await page.waitForSelector('[data-testid=courses]');
  const crsMark = await page.locator('[data-testid=crs-item]').nth(1).locator('.crs-mark').textContent();
  await page.click('[data-testid=crs-tab-make]');
  await page.click('[data-testid=crs-new]');
  await page.fill('[data-testid=crs-edit-title]', 'Kaftan in a week');
  await page.selectOption('[data-testid=crs-add-item]', 'lesson:measure');
  await page.selectOption('[data-testid=crs-add-item]', 'exercise:ex-short-kaftan');
  await page.waitForTimeout(300);
  const crsOwn = await H(() => JSON.parse(localStorage.getItem('scarcies-studio.courses.v1')));
  const crsLearn = await H(() => JSON.parse(localStorage.getItem('scarcies.learn')));
  check('Courses: two built-in courses; an exercise started from a course and checked keeps its mark; a teacher course with a lesson and an exercise is kept',
    crsCount === 2 && /measurements/i.test(crsExercise ?? '') && /^best \d+%/.test(crsMark ?? '') && typeof crsLearn?.scores?.['ex-measure-inches']?.best === 'number' && crsOwn?.courses?.[0]?.title === 'Kaftan in a week' && crsOwn.courses[0].units[0].items.length === 2,
    { crsCount, crsExercise, crsMark, own: crsOwn?.courses?.[0]?.units?.[0]?.items });
  await page.keyboard.press('Escape');

  // the web version keeps its records in IndexedDB (up to hundreds of MB), not local storage
  await page.waitForTimeout(500);
  const where = await H(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('scarcies-studio'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const keys = await new Promise((res) => { const r = db.transaction('records').objectStore('records').getAllKeys(); r.onsuccess = () => res(r.result); });
    db.close();
    return { idb: keys, local: Object.keys(localStorage).filter((k) => /clients|user-library|blocks|autosave/.test(k)) };
  });
  check('Web storage: the client book, library and blocks are kept in IndexedDB, none left in local storage', ['scarcies-studio.clients.v1', 'scarcies-studio.user-library.v1', 'scarcies-studio.blocks.v1'].every((k) => where.idb.includes(k)) && where.local.length === 0, where);

  // the installed web app opens with no signal: a fresh visitor, then the connection drops
  const offCtx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const off = await offCtx.newPage();
  await off.goto(`http://localhost:${PORT}/`);
  await off.waitForSelector('[data-testid=menu-file]', { timeout: 30000 });
  const swReady = await off.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active)).catch(() => false);
  // the page is in the worker's hands, and everything the studio starts with is kept (the 3D mirror too)
  await off.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  const swKept = await off.evaluate(async () => { const c = await caches.open((await caches.keys()).find((k) => k.startsWith('scarcies-'))); return (await c.keys()).map((r) => r.url.split('/').pop()); }).catch(() => []);
  await offCtx.setOffline(true);
  await off.reload();
  const offlineOpen = await off.waitForSelector('[data-testid=menu-file]', { timeout: 15000 }).then(() => true, () => false);
  const manifest = await off.evaluate(() => document.querySelector('link[rel=manifest]')?.getAttribute('href'));
  await off.screenshot({ path: `${OUT}/web-offline-phone.png` });
  check('Offline web app: after one visit the app opens again with the connection off, and it can be installed (manifest)', swReady && offlineOpen && manifest === './manifest.webmanifest' && swKept.some((f) => /^FittingRoom-/.test(f)), { swReady, offlineOpen, manifest, swKept });
  await offCtx.close();

  // online tutorial: a recorded 3D drape stepped through on a phone, then "try it" opens the lesson in the studio
  const tutCtx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await tutCtx.route('**/*', (route) => (route.request().url().startsWith(`http://localhost:${PORT}`) ? route.continue() : (external.push(route.request().url()), route.abort())));
  const tut = await tutCtx.newPage();
  const tutErrors = [];
  tut.on('pageerror', (e) => tutErrors.push(e.message));
  await tut.goto(`http://localhost:${PORT}/tutorial.html`);
  const tutList = await tut.$$eval('[data-testid^=tutorial-]', (els) => els.map((e) => e.getAttribute('data-testid')));
  await tut.click('[data-testid=tutorial-kaftan]');
  await tut.waitForSelector('[data-testid=tutorial-view] canvas', { timeout: 20000 });
  const tutSteps = [];
  for (let k = 0; k < 4; k++) {
    await tut.waitForFunction(() => window.__tutorial && !window.__tutorial.playing, null, { timeout: 20000 });
    tutSteps.push(await tut.evaluate(() => window.__tutorial.t));
    await tut.click('[data-testid=tutorial-next]');
  }
  await tut.waitForSelector('[data-testid=tutorial-try] a', { timeout: 5000 });
  await tut.screenshot({ path: `${OUT}/tutorial-phone-last-step.png` });
  const tryHref = await tut.getAttribute('[data-testid=tutorial-try] a >> nth=2', 'href');
  await tut.click('[data-testid=tutorial-try] a >> nth=2');
  const lessonOpen = await tut.waitForSelector('[data-testid=lesson-view]', { timeout: 20000 }).then(() => true, () => false);
  check('Online tutorial: the kaftan replay steps from flat pieces to settled on a phone screen, and "try it" opens the Reshape lesson in the studio', tutSteps.length === 4 && tutSteps[0] === -2 && tutSteps[3] >= 1 && lessonOpen && tutErrors.length === 0, { tutSteps, tryHref, lessonOpen, tutErrors });
  // the other recorded tutorials open and settle too
  for (const id of ['iro-buba', 'agbada', 'kaba']) {
    await tut.goto('about:blank');
    await tut.goto(`http://localhost:${PORT}/tutorial.html#${id}`);
    await tut.waitForSelector('[data-testid=tutorial-view] canvas', { timeout: 20000 });
    const steps = await tut.evaluate(() => window.__tutorial?.steps);
    for (let k = 1; k < steps; k++) {
      await tut.waitForFunction(() => window.__tutorial && !window.__tutorial.playing, null, { timeout: 20000 });
      await tut.click('[data-testid=tutorial-next]');
    }
    await tut.waitForFunction(() => window.__tutorial && !window.__tutorial.playing, null, { timeout: 20000 });
    const end = await tut.evaluate(() => window.__tutorial.t);
    await tut.screenshot({ path: `${OUT}/tutorial-${id}-phone.png` });
    check(`Online tutorial: ${id} is listed, plays through all its steps to the settled drape`, tutList.includes(`tutorial-${id}`) && end >= 5.9 && tutErrors.length === 0, { tutList, end, tutErrors });
  }
  await tutCtx.close();

  check('no network requests outside the app (bundled assets only)', external.length === 0, { external });
  check('no page errors', errors.length === 0, { errors });
} catch (e) {
  check('e2e run completed', false, { error: String(e) });
  console.log('page errors:', errors);
  console.log('console (last 30):\n' + consoleLines.slice(-30).join('\n'));
  await page.screenshot({ path: `${OUT}/e2e-failure.png` }).catch(() => {});
} finally {
  writeFileSync(`${OUT}/e2e-report.json`, JSON.stringify({ when: new Date().toISOString(), environment: `${process.platform} ${process.arch}, headless Chromium (SwiftShader WebGL), vite preview of production build`, results }, null, 2));
  await browser.close();
  server.kill();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
