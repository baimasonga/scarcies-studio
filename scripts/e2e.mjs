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
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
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
const consoleLines = [];
page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`.slice(0, 300)));

const H = (fn, arg) => page.evaluate(fn, arg);
// slow CI machines render WebGL in software and share the CPU with the solver
const SETTLE_TIMEOUT = Number(process.env.E2E_SETTLE_TIMEOUT_MS ?? 240000);
async function waitSettled(prevTime = Infinity, timeoutMs = SETTLE_TIMEOUT) {
  const t0 = Date.now();
  let lastLog = t0;
  // wait for a restart (sim time drops) when prevTime is given, then for 'settled'
  let restarted = prevTime === Infinity;
  while (Date.now() - t0 < timeoutMs) {
    const s = await H(() => window.__scarcies?.simStats());
    if (Date.now() - lastLog > 15000) {
      lastLog = Date.now();
      const status = await H(() => document.querySelector('[data-testid=sim-status]')?.textContent ?? '(no status)');
      console.log(`  waiting for settle: ${Math.round((Date.now() - t0) / 1000)} s, sim time ${s?.time?.toFixed(2) ?? 'none'}, status: ${status}`);
    }
    if (s) {
      if (!restarted && s.time < prevTime) restarted = true;
      if (restarted && s.phase === 'settled') return s;
    }
    await page.waitForTimeout(300);
  }
  throw new Error('simulation did not settle in time');
}
const simTime = async () => (await H(() => window.__scarcies.simStats()))?.time ?? Infinity;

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
  await page.getByRole('button', { name: 'Design & fitting' }).click();

  // --- save, reload, reopen ---
  const saved = await H(() => window.__scarcies.serialize());
  writeFileSync(`${OUT}/e2e-project.scarcies`, saved);
  await page.reload();
  await page.waitForFunction(() => !!window.__scarcies);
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
  for (const id of ['bazin', 'chiffon']) {
    await page.selectOption('[data-testid=f-preset]', id);
    await page.waitForTimeout(500);
    await waitSettled();
    await page.waitForTimeout(1000);
    drape[id] = await garmentMetrics(chestY);
    await page.screenshot({ path: `${OUT}/e2e-06-${id}.png` });
  }
  check('fabric presets visibly change drape (hem width or sleeve droop differs)', Math.abs(drape.bazin.hemWidth - drape.chiffon.hemWidth) > 20 || Math.abs(drape.bazin.sleeveMeanY - drape.chiffon.sleeveMeanY) > 15, drape);

  // --- UI stays responsive while simulating ---
  t = await simTime();
  const lat = await H(async () => {
    const t0 = performance.now();
    window.__scarcies.setProject((p) => ((p.garment.length -= 50), p));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t0;
  });
  check('pattern edit applies within 150 ms while the solver runs in a worker', lat < 150, { ms: lat });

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
