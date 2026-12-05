// Bakes each pattern piece's fabric, motifs and trims into one canvas in piece
// millimetres. The same canvas is used for the flat pattern view, the 3D
// garment (UVs come from the piece rest coordinates) and exports, so a motif
// placed on the flat piece lands in the same spot everywhere.

import { PatternPiece, cuttingLoop, bridgedPoints } from '../core/pattern';
import { Project, Asset, FabricSettings, fabricFor } from '../core/project';
import { bounds, Vec2, pointAt, polylineLength, offsetLoop } from '../core/geometry';
import { Band, StackEntry, TextureLayer, compositeOp, entryLook, pieceStack } from '../core/textureLayers';

export interface BakedPiece {
  pieceId: string;
  canvas: HTMLCanvasElement;
  /** piece-space rectangle the canvas covers, mm */
  minX: number;
  minY: number;
  widthMm: number;
  heightMm: number;
  pxPerMm: number;
  /** height channel (white raised), when anything on the piece has relief */
  relief?: HTMLCanvasElement;
  /** roughness channel (dark glossy), when anything on the piece shines */
  rough?: HTMLCanvasElement;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = src;
    });
    imageCache.set(src, p);
  }
  return p;
}

export async function loadAssetImages(assets: Record<string, Asset>): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    Object.values(assets).map(async (a) => {
      try {
        map.set(a.id, await loadImage(a.dataUrl));
      } catch {
        /* missing image: piece is drawn plain */
      }
    }),
  );
  return map;
}

/** Fabric repeat matrix: image pixels -> piece mm. */
export function fabricMatrix(f: FabricSettings, img: { width: number; height: number }): DOMMatrix {
  const s = f.repeatWidthMm / img.width;
  const rot = f.rotationDeg + (f.direction === 'weft' ? 90 : 0);
  return new DOMMatrix().translateSelf(f.offsetXMm, f.offsetYMm).rotateSelf(rot).scaleSelf(s, s);
}

function pathLoop(ctx: CanvasRenderingContext2D, loop: Vec2[]) {
  ctx.beginPath();
  loop.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

function drawTrim(ctx: CanvasRenderingContext2D, edgePts: Vec2[], img: HTMLImageElement, widthMm: number) {
  const total = polylineLength(edgePts);
  const tileLen = widthMm * (img.width / img.height);
  const step = 4;
  for (let s = 0; s < total; s += step) {
    const { p, tangent } = pointAt(edgePts, s / total);
    const seg = Math.min(step, total - s) + 0.6;
    const srcX = ((s % tileLen) / tileLen) * img.width;
    const srcW = Math.min((seg / tileLen) * img.width, img.width - srcX);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(tangent.y, tangent.x));
    // +y in this frame is the inward side of a clockwise (y-down) boundary
    ctx.drawImage(img, srcX, 0, Math.max(srcW, 0.5), img.height, 0, 0, seg, widthMm);
    ctx.restore();
  }
}

/** Edge polylines on the sewing line, and the same loop moved inward by `inset` mm, split back into edges. */
function insetEdges(piece: PatternPiece, inset: number): { id: string; pts: Vec2[] }[] {
  const loop: Vec2[] = [];
  const spans: { id: string; from: number; to: number }[] = [];
  for (const e of piece.edges) {
    const ep = bridgedPoints(e);
    const from = loop.length;
    loop.push(...ep.slice(0, -1));
    spans.push({ id: e.id, from, to: loop.length });
  }
  if (loop.length < 3) return [];
  const moved = inset ? offsetLoop(loop, loop.map(() => -inset)) : loop;
  return spans.map((sp) => ({ id: sp.id, pts: Array.from({ length: sp.to - sp.from + 1 }, (_, k) => moved[(sp.from + k) % moved.length]) }));
}

/** Rows of topstitching: dashes along the chosen edges, set in from the sewing line. */
function drawStitch(ctx: CanvasRenderingContext2D, piece: PatternPiece, l: TextureLayer, colour: string) {
  const rows = Math.max(1, Math.min(2, l.rows ?? 1));
  const stitch = Math.max(1, l.stitchMm ?? 3);
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.setLineDash([stitch * 0.82, stitch * 0.18 + 0.6]);
  for (let r = 0; r < rows; r++) {
    const edges = insetEdges(piece, (l.insetMm ?? 6) + r * (l.rowGapMm ?? 6));
    const whole = l.edgeId === 'all' || !l.edgeId;
    if (whole) {
      ctx.beginPath();
      edges.forEach((e, i) => e.pts.forEach((p, k) => (i === 0 && k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))));
      ctx.closePath();
      ctx.stroke();
    } else
      for (const e of edges.filter((x) => x.id === l.edgeId)) {
        ctx.beginPath();
        e.pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      }
  }
  ctx.restore();
}

/** Clip to a band of the piece (rows top..bottom, piece mm), when the layer has one. */
function clipBand(ctx: CanvasRenderingContext2D, band: Band | undefined, minX: number, widthMm: number) {
  if (!band) return;
  ctx.beginPath();
  ctx.rect(minX, Math.min(band.top, band.bottom), widthMm, Math.abs(band.bottom - band.top));
  ctx.clip();
}

/**
 * Draw one stack entry in its own colours, in piece millimetres.
 */
function drawEntry(ctx: CanvasRenderingContext2D, e: StackEntry, piece: PatternPiece, images: Map<string, HTMLImageElement>, area: { minX: number; minY: number; widthMm: number; heightMm: number }) {
  const { minX, minY, widthMm, heightMm } = area;
  if (e.kind === 'trim') {
    const ed = piece.edges.find((x) => x.id === e.item.edgeId);
    const img = images.get(e.item.assetId);
    if (ed && img) drawTrim(ctx, bridgedPoints(ed), img, e.item.widthMm);
    return;
  }
  if (e.kind === 'motif') {
    const m = e.item;
    const img = images.get(m.assetId);
    if (!img) return;
    const h = m.widthMm * (img.height / img.width);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate((m.rotationDeg * Math.PI) / 180);
    ctx.drawImage(img, -m.widthMm / 2, -h / 2, m.widthMm, h);
    ctx.restore();
    return;
  }
  const l = e.item;
  ctx.save();
  if (l.kind === 'stitch') {
    drawStitch(ctx, piece, l, l.colour ?? '#f3e7c9');
    ctx.restore();
    return;
  }
  clipBand(ctx, l.band, minX, widthMm);
  const top = l.band ? Math.min(l.band.top, l.band.bottom) : minY;
  const bottom = l.band ? Math.max(l.band.top, l.band.bottom) : minY + heightMm;
  if (l.kind === 'colour') {
    if (l.fadeTo) {
      const g = ctx.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, l.colour ?? '#ffffff');
      g.addColorStop(1, l.fadeTo);
      ctx.fillStyle = g;
    } else ctx.fillStyle = l.colour ?? '#ffffff';
    ctx.fillRect(minX, top, widthMm, bottom - top);
  } else {
    const img = l.assetId ? images.get(l.assetId) : undefined;
    const pat = img && ctx.createPattern(img, 'repeat');
    if (img && pat) {
      const s = (l.repeatWidthMm ?? 300) / img.width;
      // a band print starts its repeat at the top of the band
      pat.setTransform(new DOMMatrix().translateSelf(l.offsetXMm ?? 0, (l.offsetYMm ?? 0) + (l.band ? top : 0)).rotateSelf(l.rotationDeg ?? 0).scaleSelf(s, s));
      ctx.fillStyle = pat;
      ctx.fillRect(minX, top, widthMm, bottom - top);
    }
  }
  ctx.restore();
}

const grey = (v: number) => {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${c},${c},${c})`;
};

/** Roughness of plain cloth, and of the glossiest thread (shine 1). */
export const ROUGH_CLOTH = 0.88;
export const ROUGH_SHINY = 0.3;

export function bakePiece(piece: PatternPiece, project: Project, images: Map<string, HTMLImageElement>, pxPerMm = 1): BakedPiece {
  const loop = cuttingLoop(piece);
  const b = bounds(loop);
  const minX = Math.floor(b.minX) - 2;
  const minY = Math.floor(b.minY) - 2;
  const widthMm = Math.ceil(b.maxX - minX) + 2;
  const heightMm = Math.ceil(b.maxY - minY) + 2;
  const k = Math.min(pxPerMm, 4096 / widthMm, 4096 / heightMm);
  const make = () => {
    const c = document.createElement('canvas');
    c.width = Math.round(widthMm * k);
    c.height = Math.round(heightMm * k);
    const x = c.getContext('2d')!;
    x.setTransform(k, 0, 0, k, -minX * k, -minY * k);
    return { c, x };
  };
  const { c: canvas, x: ctx } = make();
  // base colour outside the print so seams never show transparent
  ctx.fillStyle = '#d9cfc0';
  ctx.fillRect(minX, minY, widthMm, heightMm);
  const fabric = fabricFor(project, piece.id);
  const fabricImg = images.get(fabric.assetId);
  if (fabricImg) {
    const pat = ctx.createPattern(fabricImg, 'repeat');
    if (pat) {
      pat.setTransform(fabricMatrix(fabric, fabricImg));
      ctx.fillStyle = pat;
      ctx.fillRect(minX, minY, widthMm, heightMm);
    }
  }
  const area = { minX, minY, widthMm, heightMm };
  const stack = pieceStack(project, piece.id)
    .map((e) => ({ e, look: entryLook(e, project.assets) }))
    .filter((x) => x.look.visible && x.look.opacity > 0);
  for (const { e, look } of stack) {
    ctx.save();
    ctx.globalAlpha = look.opacity;
    ctx.globalCompositeOperation = compositeOp(look.blend);
    drawEntry(ctx, e, piece, images, area);
    ctx.restore();
  }
  const out: BakedPiece = { pieceId: piece.id, canvas, minX, minY, widthMm, heightMm, pxPerMm: k };
  // relief and shine only exist where something raised or glossy was added
  const raised = stack.filter((y) => y.look.relief > 0 || y.look.shine > 0);
  if (raised.length) {
    const relief = stack.some((y) => y.look.relief > 0) ? make() : null;
    const rough = stack.some((y) => y.look.shine > 0) ? make() : null;
    if (relief) (relief.x.fillStyle = '#000'), relief.x.fillRect(minX, minY, widthMm, heightMm);
    if (rough) (rough.x.fillStyle = grey(ROUGH_CLOTH)), rough.x.fillRect(minX, minY, widthMm, heightMm);
    // each entry's shape, drawn once in colour on a scratch canvas and turned into a flat mask
    const scratch = make();
    const px = (x: CanvasRenderingContext2D) => x.setTransform(1, 0, 0, 1, 0, 0);
    const mm = (x: CanvasRenderingContext2D) => x.setTransform(k, 0, 0, k, -minX * k, -minY * k);
    const mask = (colour: string) => {
      const x = scratch.x;
      x.save();
      px(x);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = colour;
      x.fillRect(0, 0, scratch.c.width, scratch.c.height);
      x.restore();
    };
    const stamp = (into: CanvasRenderingContext2D, alpha: number) => {
      into.save();
      px(into);
      into.globalAlpha = alpha;
      into.drawImage(scratch.c, 0, 0);
      into.restore();
    };
    for (const { e, look } of raised) {
      px(scratch.x);
      scratch.x.clearRect(0, 0, scratch.c.width, scratch.c.height);
      mm(scratch.x);
      drawEntry(scratch.x, e, piece, images, area);
      // only raised things add height: a dye over embroidery leaves the embroidery raised
      if (relief && look.relief > 0) (mask('#fff'), stamp(relief.x, look.opacity * look.relief));
      // black over the cloth's grey at this strength leaves ROUGH_CLOTH - (ROUGH_CLOTH - ROUGH_SHINY) * shine
      if (rough && look.shine > 0) (mask('#000'), stamp(rough.x, (look.opacity * (ROUGH_CLOTH - ROUGH_SHINY) * look.shine) / ROUGH_CLOTH));
    }
    if (relief) out.relief = relief.c;
    if (rough) out.rough = rough.c;
  }
  return out;
}

export { pathLoop };
