// Browser-side export helpers: rasterise sheets, compose illustrations.

import { Op, Sheet } from './drawing';
import { buildPdf } from './pdf';
import { loadImage } from '../render/texture';
import type { ViewName } from '../ui/FittingRoom';
import { Project } from '../core/project';
import { fabricMatrix } from '../render/texture';

async function drawOps(ctx: CanvasRenderingContext2D, ops: Op[]) {
  for (const o of ops) {
    if (o.t === 'path') {
      if (o.pts.length < 2) continue;
      ctx.beginPath();
      o.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (o.closed) ctx.closePath();
      ctx.setLineDash(o.dash ?? []);
      ctx.lineWidth = o.width ?? 0.3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (o.fill) {
        ctx.fillStyle = o.fill;
        ctx.fill();
      }
      if (o.stroke) {
        ctx.strokeStyle = o.stroke;
        ctx.stroke();
      }
    } else if (o.t === 'text') {
      ctx.font = `${o.bold ? 'bold ' : ''}${o.size}px Helvetica, Arial, sans-serif`;
      ctx.fillStyle = o.color ?? '#000';
      ctx.textAlign = o.anchor === 'middle' ? 'center' : o.anchor === 'end' ? 'right' : 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(o.text, o.x, o.y);
    } else {
      const img = await loadImage(o.dataUrl);
      ctx.drawImage(img, o.x, o.y, o.w, o.h);
    }
  }
}

export async function sheetToCanvas(sheet: Sheet, pxPerMm: number, background = '#ffffff'): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = Math.round(sheet.widthMm * pxPerMm);
  c.height = Math.round(sheet.heightMm * pxPerMm);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(pxPerMm, pxPerMm);
  if (sheet.clipped && sheet.clip) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(sheet.clip.x, sheet.clip.y, sheet.clip.w, sheet.clip.h);
    ctx.clip();
    ctx.translate(sheet.clippedOffset?.x ?? 0, sheet.clippedOffset?.y ?? 0);
    await drawOps(ctx, sheet.clipped);
    ctx.restore();
  }
  await drawOps(ctx, sheet.ops);
  return c;
}

export function canvasBlob(c: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality = 0.92): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    c.toBlob(
      async (b) => {
        if (!b) return reject(new Error('Could not encode image'));
        resolve(new Uint8Array(await b.arrayBuffer()));
      },
      type,
      quality,
    ),
  );
}

export interface IllustrationOptions {
  title: string;
  subtitle: string;
  background: 'transparent' | string;
}

/** Compose front, side and back renders side by side with captions. */
export function composeIllustration(views: Record<ViewName, HTMLCanvasElement>, opt: IllustrationOptions): HTMLCanvasElement {
  const v = views.front;
  const cap = 140;
  const c = document.createElement('canvas');
  c.width = v.width * 3;
  c.height = v.height + cap;
  const ctx = c.getContext('2d')!;
  if (opt.background !== 'transparent') {
    ctx.fillStyle = opt.background;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  (['front', 'side', 'back'] as ViewName[]).forEach((name, i) => {
    ctx.drawImage(views[name], i * v.width, cap);
    ctx.fillStyle = '#3b3b3b';
    ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(name.toUpperCase(), i * v.width + v.width / 2, cap + 30);
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1b1b1b';
  ctx.font = 'bold 48px Helvetica, Arial, sans-serif';
  ctx.fillText(opt.title, 40, 64);
  ctx.font = '28px Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#4a4a4a';
  ctx.fillText(opt.subtitle, 40, 108);
  return c;
}

export function illustrationPdf(composite: HTMLCanvasElement, title: string): Uint8Array {
  // JPEG on white, placed on an A4 landscape page with a margin
  const flat = document.createElement('canvas');
  flat.width = composite.width;
  flat.height = composite.height;
  const ctx = flat.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(composite, 0, 0);
  const jpeg = flat.toDataURL('image/jpeg', 0.92);
  const W = 297;
  const H = 210;
  const m = 10;
  const k = Math.min((W - 2 * m) / flat.width, (H - 2 * m) / flat.height);
  const w = flat.width * k;
  const h = flat.height * k;
  return buildPdf([{ widthMm: W, heightMm: H, ops: [{ t: 'image', x: (W - w) / 2, y: (H - h) / 2, w, h, dataUrl: jpeg }] }], { title });
}

/** 1:1-ish fabric swatch (100 x 100 mm area of the placed print) as a JPEG data URL. */
export async function fabricSwatch(project: Project, sizeMm = 100, px = 400): Promise<string | undefined> {
  const asset = project.assets[project.fabric.assetId];
  if (!asset) return undefined;
  const img = await loadImage(asset.dataUrl);
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d')!;
  ctx.scale(px / sizeMm, px / sizeMm);
  const pat = ctx.createPattern(img, 'repeat')!;
  pat.setTransform(fabricMatrix(project.fabric, img));
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, sizeMm, sizeMm);
  return c.toDataURL('image/jpeg', 0.9);
}
