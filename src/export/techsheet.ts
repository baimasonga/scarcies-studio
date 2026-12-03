// Technical sheet: front/back flat drawings with dimensions, fabric swatch,
// measurements and construction notes. Flats are a presentation drawing at a
// stated reduced scale; they are NOT a cutting pattern.

import { Pattern, sewingLoop } from '../core/pattern';
import { Project, designParams, projectGarment } from '../core/project';
import { Vec2, v, bounds } from '../core/geometry';
import { MEASUREMENT_INFO, isTaken, fmt } from '../core/measurements';
import { presetById } from '../sim/solver';
import { materialById } from '../library/materials';
import { Op, Sheet, rect } from './drawing';
import { trimNeeds, embroideryNotes } from './notions';

function dimLine(a: Vec2, b: Vec2, label: string, offset: Vec2): Op[] {
  const A = v(a.x + offset.x, a.y + offset.y);
  const B = v(b.x + offset.x, b.y + offset.y);
  const ops: Op[] = [
    { t: 'path', pts: [a, A], width: 0.15, stroke: '#7a7a7a' },
    { t: 'path', pts: [b, B], width: 0.15, stroke: '#7a7a7a' },
    { t: 'path', pts: [A, B], width: 0.25, stroke: '#1d3b6b' },
  ];
  const mid = v((A.x + B.x) / 2, (A.y + B.y) / 2);
  const vertical = Math.abs(A.x - B.x) < Math.abs(A.y - B.y);
  ops.push({ t: 'text', x: vertical ? mid.x + 1.5 : mid.x, y: vertical ? mid.y : mid.y - 1.5, size: 2.8, anchor: vertical ? 'start' : 'middle', text: label, color: '#1d3b6b' });
  return ops;
}

/** Garment outline (body + sleeves laid flat) in piece mm. */
export function flatOutline(pattern: Pattern, which: 'front' | 'back'): Vec2[][] {
  const leg = pattern.pieces.find((p) => p.id === (which === 'front' ? 'legFront#R' : 'legBack#R'));
  if (leg) {
    // trousers: the right leg as drafted, the left mirrored beside it
    const loop = sewingLoop(leg);
    return [loop, loop.map((q) => v(-q.x, q.y))];
  }
  const body = pattern.pieces.find((p) => p.id === which)!;
  const D = pattern.dimensions;
  const loop = sewingLoop(body);
  const b = bounds(loop);
  const hw = D.panelWidth / 2;
  const s = body.edges.find((e) => e.id === 'shoulderR')!.points[1].y;
  const AH = D.armholeDepth;
  const Ls = D.sleevePieceLength;
  const cuffHalf = D.cuff / 2;
  const sleeve = (side: 1 | -1): Vec2[] => [
    v(side * hw, s),
    v(side * (hw + Ls), s + Ls * 0.08),
    v(side * (hw + Ls), s + Ls * 0.08 + cuffHalf),
    v(side * hw, s + AH),
  ];
  void b;
  return [loop, sleeve(1), sleeve(-1)];
}

export interface TechSheetInput {
  project: Project;
  pattern: Pattern;
  swatchJpeg?: string; // data URL
  date: string;
}

export function techSheet({ project, pattern, swatchJpeg, date }: TechSheetInput): Sheet {
  const W = 297;
  const H = 210;
  const ops: Op[] = [];
  const unit = project.client.unit;
  const D = pattern.dimensions;
  const P = designParams(project);
  // only the kaftan flares at the hem
  const flare = P.hemFlare ?? 0;
  ops.push({ t: 'path', pts: rect(8, 8, W - 16, H - 16), closed: true, width: 0.3, stroke: '#1b1b1b' });
  ops.push({ t: 'text', x: 12, y: 17, size: 6, bold: true, text: `${project.name}: technical sheet` });
  ops.push({ t: 'text', x: 12, y: 23, size: 3.2, text: `Template: ${project.template.name}   Client: ${project.client.name}   ${projectGarment(project).name} draft v${pattern.draftVersion}   ${date}` });

  // flats
  const scaleDen = 18;
  const k = 1 / scaleDen;
  const drawFlat = (which: 'front' | 'back', ox: number, oy: number, title: string) => {
    const loops = flatOutline(pattern, which);
    const tr = (p: Vec2) => v(ox + p.x * k, oy + p.y * k);
    for (const l of loops) ops.push({ t: 'path', pts: l.map(tr), closed: true, width: 0.35, stroke: '#1b1b1b', fill: '#f6ead2' });
    // slit marks
    if (D.sideSlit > 0) {
      const y = D.length - D.sideSlit;
      for (const side of [1, -1]) {
        const xw = (D.panelWidth / 2 + flare * ((y - (D.armholeDepth + designParams(project).shoulderSlope)) / (D.length - D.armholeDepth - designParams(project).shoulderSlope))) * side;
        ops.push({ t: 'path', pts: [tr(v(xw - side * 4, y)), tr(v(xw + side * 2, y))], width: 0.3, stroke: '#c1121f' });
      }
    }
    if (which === 'front')
      for (const m of project.motifs.filter((x) => x.pieceId === 'front' && !x.hidden)) {
        const c = tr(v(m.x, m.y));
        const r = (m.widthMm / 2) * k;
        ops.push({ t: 'path', pts: Array.from({ length: 33 }, (_, i) => v(c.x + r * Math.cos((i / 32) * Math.PI * 2), c.y + r * Math.sin((i / 32) * Math.PI * 2))), width: 0.25, stroke: '#b8860b', dash: [1, 0.8] });
      }
    ops.push({ t: 'text', x: ox, y: oy - 6, size: 3.6, bold: true, anchor: 'middle', text: title });
    const hw = D.panelWidth / 2;
    if (D.trousers) {
      if (which === 'front') {
        const out = pattern.pieces.find((p) => p.id === 'legFront#R')!.edges.find((e) => e.id === 'outseam')!.points;
        ops.push(...dimLine(tr(out[0]), tr(v(out[0].x, D.length)), `Length ${fmt(D.length, unit)}`, v(10, 0)));
        ops.push(...dimLine(tr(v(-out[0].x, 0)), tr(out[0]), `Waist (gathered) ${fmt(D.waistRound, unit)}`, v(0, -4)));
      } else ops.push(...dimLine(tr(v(0, D.rise)), tr(v(0, 0)), `Rise ${fmt(D.rise, unit)}`, v(-12, 0)));
    } else if (which === 'front') {
      ops.push(...dimLine(tr(v(-hw - flare, 0)), tr(v(-hw - flare, D.length)), `Length ${fmt(D.length, unit)}`, v(-14, 0)));
      ops.push(...dimLine(tr(v(-hw, designParams(project).shoulderSlope + D.armholeDepth)), tr(v(hw, designParams(project).shoulderSlope + D.armholeDepth)), `1/2 chest ${fmt(D.panelWidth, unit)}`, v(0, 0)));
      ops.push(...dimLine(tr(v(-hw - flare, D.length)), tr(v(hw + flare, D.length)), `Hem (per panel) ${fmt(D.hemWidthPerPanel, unit)}`, v(0, 6)));
      if (D.sleevePieceLength > 0) ops.push(...dimLine(tr(v(hw, designParams(project).shoulderSlope)), tr(v(hw + D.sleevePieceLength, designParams(project).shoulderSlope + D.sleevePieceLength * 0.08)), `Sleeve ${fmt(D.sleevePieceLength, unit)}`, v(0, -5)));
    } else if ((D.sideSlit ?? 0) > 0) {
      ops.push(...dimLine(tr(v(hw + flare, D.length - D.sideSlit)), tr(v(hw + flare, D.length)), `Slit ${fmt(D.sideSlit, unit)}`, v(10, 0)));
    }
  };
  drawFlat('front', 70, 40, 'FRONT (flat)');
  drawFlat('back', 170, 40, 'BACK (flat)');
  ops.push({ t: 'text', x: 12, y: 40 + (D.length + 40) * k + 8, size: 2.8, text: `Flats drawn at 1:${scaleDen}. Presentation drawing only; use the cutting pattern for actual size.` });

  // swatch
  const sx = 228;
  ops.push({ t: 'text', x: sx, y: 33, size: 3.6, bold: true, text: 'Fabric' });
  if (swatchJpeg) ops.push({ t: 'image', x: sx, y: 36, w: 55, h: 55, dataUrl: swatchJpeg });
  ops.push({ t: 'path', pts: rect(sx, 36, 55, 55), closed: true, width: 0.25, stroke: '#1b1b1b' });
  const fab = project.assets[project.fabric.assetId];
  const preset = presetById(project.fabric.presetId);
  const fl = [
    `${fab?.name ?? project.fabric.assetId}`,
    'Swatch: 100 mm square of the print as placed',
    `Repeat width ${fmt(project.fabric.repeatWidthMm, unit)}, ${project.fabric.direction === 'warp' ? 'along grain' : 'cross grain'}, rot ${project.fabric.rotationDeg} deg`,
    `Drape preset: ${preset.name}`,
    ...(project.fabric.materialId && materialById(project.fabric.materialId) ? [`Fabric type: ${materialById(project.fabric.materialId)!.name}`] : []),
  ];
  fl.forEach((t, i) => ops.push({ t: 'text', x: sx, y: 96 + i * 4.2, size: 2.7, text: t }));

  // measurements & notes
  let y = 118;
  ops.push({ t: 'text', x: sx, y, size: 3.4, bold: true, text: 'Measurements (body)' });
  y += 4.5;
  // the main measurements and every other one taken (estimates are not printed: a tailor reads this as measured)
  const taken = MEASUREMENT_INFO.filter((i) => i.group === 'main' || isTaken(project.client.measurements, i.key));
  const step = taken.length > 12 ? 3.3 : 3.6;
  for (const info of taken) {
    ops.push({ t: 'text', x: sx, y, size: taken.length > 12 ? 2.4 : 2.6, text: `${info.label}: ${fmt(project.client.measurements[info.key]!, unit)}` });
    y += step;
  }
  y += 1.5;
  ops.push({ t: 'text', x: sx, y, size: 2.6, text: D.trousers ? `Hip ease ${fmt(P.hipEase, unit)} -> finished ${fmt(D.finishedHip, unit)}` : P.chestEase !== undefined ? `Chest ease ${fmt(P.chestEase, unit)} -> finished ${fmt(D.finishedChest, unit)}` : `Finished width round ${fmt(D.finishedChest, unit)}` });

  const notes = [
    `Seam allowance ${P.seamAllowance} mm; hem ${P.hemAllowance} mm; neckline ${P.neckAllowance} mm${project.template.garment === 'shirt' ? '' : ' (faced)'}.`,
    ...constructionNotes(project, pattern),
    ...trimNeeds(project, pattern).map((t) => `Trim: ${t.name}, ${t.widthMm} mm wide, on ${t.spots.join(', ')}: ${fmt(t.lengthMm, unit)} in all; buy ${(t.buyMm / 1000).toFixed(1)} m (adds 5% and 10 cm for joins).`),
    ...Object.entries(project.pieceFabrics ?? {}).map(([pid, f]) => `Contrast fabric on ${pid}: ${project.assets[f.assetId]?.name ?? f.assetId}, repeat width ${fmt(f.repeatWidthMm, unit)}.`),
    ...embroideryNotes(project).map((e) => `Embroidery: ${e.name}, ${e.widthMm} x ${e.heightMm} mm on ${e.pieceId}, centre ${e.x} mm from centre, ${e.y} mm below the shoulder line. Stitches: ${e.stitch}. Threads: ${e.threads.join(', ')}.`),
    ...project.motifs.filter((m) => !m.hidden && project.assets[m.assetId]?.recipe?.library !== 'embroidery').map((m) => `Motif: ${project.assets[m.assetId]?.name ?? m.assetId}, ${m.widthMm} mm wide, centre ${m.x} mm from CF, ${m.y} mm below HPS on ${m.pieceId}.`),
  ];
  let ny = 40 + (D.length + 40) * k + 16;
  ops.push({ t: 'text', x: 12, y: ny, size: 3.4, bold: true, text: 'Construction notes' });
  ny += 4.6;
  notes.forEach((t, i) => {
    for (const line of wrap(`${i + 1}. ${t}`, 115)) {
      ops.push({ t: 'text', x: 12, y: ny, size: 2.7, text: line });
      ny += 3.6;
    }
  });
  return { widthMm: W, heightMm: H, ops };
}

/** Sewing order for each block, in the tailor's words. */
function constructionNotes(project: Project, pattern: Pattern): string[] {
  const D = pattern.dimensions;
  const P = designParams(project);
  const unit = project.client.unit;
  const slit = (D.sideSlit ?? 0) > 0;
  const sides = slit ? `Sew side and underarm seams in one pass, stopping ${fmt(D.sideSlit, unit)} above the hem for the slits; finish slit edges.` : 'Sew side and underarm seams in one pass.';
  switch (project.template.garment) {
    case 'shirt':
      return [
        `Cut the centre-front slash ${fmt(D.placketLength, unit)} down. Sew a placket strip to each side, fold it in half to the inside and topstitch; lap right over left (left over right for a woman's shirt).`,
        'Join front to back at the shoulders.',
        'Set the sleeves into the armholes, easing the sleeve head: single notch to the front, double to the back, top notch to the shoulder seam.',
        sides,
        `Cut and bind the sleeve placket slash. Fold the pleats at the sleeve end toward the placket so the sleeve end fits the cuff (${fmt(P.cuffPleats, unit)} taken up).`,
        `Interface one of each cuff pair. Sew the cuffs (${fmt(D.cuffBand, unit)} round, ${fmt(D.cuffDepth, unit)} deep), with the ${fmt(P.overlap, unit)} button overlap at the back of the wrist.`,
        `Interface one collar stand. Sew the stand to the neckline matching its notches to the shoulder seams and centre back (${fmt(D.collarLength, unit)} round), then close the inner stand over the seam.`,
        `Buttonholes: ${Math.round(P.buttons)} on the placket, one on the collar stand, one on each cuff.`,
        'Hem the body with a double-turned hem.',
      ];
    case 'sokoto':
      return [
        'Sew each leg\'s outseam and inseam, front to back, matching the notches (single at the front, double at the back).',
        'Turn one leg right side out and put it inside the other; sew the crotch seam in one pass from the front waist to the back waist.',
        `Fold the waist down to a ${fmt(P.casing, unit)} casing, leaving a gap at the centre front, and thread the drawstring.`,
        `Hem the legs (${fmt(D.hemRound, unit)} round) with a double-turned hem.`,
      ];
    case 'agbada':
      return [
        'Join front to back along the long shoulder seams, from the neck to the outer corners, matching the notches. Press open.',
        `Sew each side seam from the hem up to the notch, leaving the top ${fmt(D.armOpening, unit)} open for the arm.`,
        'Face the neckline; embroider the front neck before the facing is closed.',
        ...(D.pocketWidth > 0 ? ['Embroider and line the chest pocket, then sew it to the front on the pocket placement, open at the top.'] : []),
        `Hem the arm openings and the hem with a double-turned hem.`,
      ];
    case 'iro-buba':
      return [
        'Blouse: join front to back at the shoulders. Face the neckline.',
        'Set the sleeves into the armholes, easing the sleeve head: single notch to the front, double to the back, top notch to the shoulder seam.',
        sides,
        'Hem the sleeves and the blouse with a double-turned hem.',
        `Wrapper: hem all four edges. It is worn wrapped once round and tied or tucked at the waist (${fmt(D.wrapperWidth, unit)} by ${fmt(D.wrapperLength, unit)}).`,
      ];
    default:
      return [
        'Join front to back at shoulders, right sides together. Press seams open.',
        'Set sleeves flat into the straight armholes, matching single notch to front, double to back, top notch to shoulder seam.',
        sides,
        'Face the neckline; if the head opening is tight, add a centre-front placket (not drafted in v1).',
        'Hem sleeves and body with a double-turned hem.',
      ];
  }
}

function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > max) {
      out.push(line);
      line = '   ' + word;
    } else line = (line + ' ' + word).trimStart();
  }
  if (line) out.push(line);
  return out;
}
