// Bakes each pattern piece's fabric, motifs and trims into one canvas in piece
// millimetres. The same canvas is used for the flat pattern view, the 3D
// garment (UVs come from the piece rest coordinates) and exports, so a motif
// placed on the flat piece lands in the same spot everywhere.

import { PatternPiece, cuttingLoop, bridgedPoints } from '../core/pattern';
import { Project, Asset, FabricSettings, fabricFor } from '../core/project';
import { bounds, Vec2, pointAt, polylineLength } from '../core/geometry';

export interface BakedPiece {
  pieceId: string;
  canvas: HTMLCanvasElement;
  /** piece-space rectangle the canvas covers, mm */
  minX: number;
  minY: number;
  widthMm: number;
  heightMm: number;
  pxPerMm: number;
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

export function bakePiece(piece: PatternPiece, project: Project, images: Map<string, HTMLImageElement>, pxPerMm = 1): BakedPiece {
  const loop = cuttingLoop(piece);
  const b = bounds(loop);
  const minX = Math.floor(b.minX) - 2;
  const minY = Math.floor(b.minY) - 2;
  const widthMm = Math.ceil(b.maxX - minX) + 2;
  const heightMm = Math.ceil(b.maxY - minY) + 2;
  const k = Math.min(pxPerMm, 4096 / widthMm, 4096 / heightMm);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthMm * k);
  canvas.height = Math.round(heightMm * k);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(k, 0, 0, k, -minX * k, -minY * k);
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
  const basePiece = piece.id.split('#')[0];
  for (const t of project.trims) {
    if (t.pieceId !== piece.id && t.pieceId !== basePiece) continue;
    const e = piece.edges.find((x) => x.id === t.edgeId);
    const img = images.get(t.assetId);
    if (e && img) drawTrim(ctx, bridgedPoints(e), img, t.widthMm);
  }
  for (const m of project.motifs) {
    if (m.hidden) continue;
    if (m.pieceId !== piece.id && m.pieceId !== basePiece) continue;
    const img = images.get(m.assetId);
    if (!img) continue;
    const h = m.widthMm * (img.height / img.width);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate((m.rotationDeg * Math.PI) / 180);
    ctx.drawImage(img, -m.widthMm / 2, -h / 2, m.widthMm, h);
    ctx.restore();
  }
  void pathLoop;
  return { pieceId: piece.id, canvas, minX, minY, widthMm, heightMm, pxPerMm: k };
}

export { pathLoop };
